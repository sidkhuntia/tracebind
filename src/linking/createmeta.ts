import { TracebindError } from '../shared/errors';
import type { FormField } from '../shared/types';
import { plainTextToAdf } from './adf';

export interface CommitPrefill { message: string; url: string; files: string[] }
export type FormValues = Record<string, string | string[]>;

interface RawSchema { type?: string; items?: string; system?: string; custom?: string }
interface RawField {
  fieldId?: string;
  key?: string;
  name?: string;
  required?: boolean;
  hasDefaultValue?: boolean;
  schema?: RawSchema;
  allowedValues?: unknown[];
}

const SKIPPED_FIELDS = new Set(['project', 'issuetype', 'reporter']);
const SELECT_TYPES = new Set(['option', 'priority', 'component', 'version']);
const MULTI_ITEM_TYPES = new Set(['option', 'component', 'version']);
const MAX_SUMMARY = 255;
const MAX_FILES = 20;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const unsupportedMessage = (name: string): string =>
  `This project needs ${name}, which Tracebind can't fill in. Create the ticket in Jira instead.`;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const asString = (value: unknown): string | undefined => (typeof value === 'string' || typeof value === 'number' ? String(value) : undefined);

function toOptions(allowed: unknown[] | undefined): { id: string; label: string }[] {
  const options: { id: string; label: string }[] = [];
  for (const entry of allowed ?? []) {
    if (!isRecord(entry)) continue;
    const id = asString(entry.id);
    const label = asString(entry.name) ?? asString(entry.value) ?? id;
    if (id && label) options.push({ id, label });
  }
  return options;
}

function textKind(fieldId: string, schema: RawSchema): FormField['kind'] {
  if (fieldId === 'description' || schema.custom?.endsWith(':textarea')) return 'paragraph';
  return 'text';
}

function kindFor(fieldId: string, schema: RawSchema, hasOptions: boolean): FormField['kind'] {
  switch (schema.type) {
    case 'string':
      return textKind(fieldId, schema);
    case 'number':
      return 'number';
    case 'date':
      return 'date';
    case 'array':
      if (schema.items === 'string') return 'labels';
      return schema.items && MULTI_ITEM_TYPES.has(schema.items) && hasOptions ? 'multiselect' : 'unsupported';
    default:
      return schema.type && SELECT_TYPES.has(schema.type) && hasOptions ? 'select' : 'unsupported';
  }
}

function prefillFor(field: FormField, commit: CommitPrefill): string | string[] | undefined {
  if (field.fieldId === 'summary') return commit.message.split('\n')[0].trim().slice(0, MAX_SUMMARY);
  if (field.fieldId === 'description') return describeCommit(commit);
  if (field.fieldId === 'labels' && field.kind === 'labels') return ['tracebind'];
  return undefined;
}

export function describeCommit(commit: CommitPrefill): string {
  const body = commit.message.split('\n').slice(1).join('\n').trim();
  const shown = commit.files.slice(0, MAX_FILES);
  const more = commit.files.length - shown.length;
  const files = shown.map((file) => `- ${file}`).concat(more > 0 ? [`- and ${more} more`] : []);
  const details = [`Commit: ${commit.url}`, ...(files.length > 0 ? ['Files:', ...files] : [])].join('\n');
  return body ? `${body}\n\n${details}` : details;
}

function toFormField(raw: unknown, commit: CommitPrefill): FormField | undefined {
  if (!isRecord(raw)) return undefined;
  const field = raw as RawField;
  const fieldId = field.fieldId ?? field.key;
  if (!fieldId || SKIPPED_FIELDS.has(fieldId)) return undefined;
  const required = field.required === true;
  if (required && field.hasDefaultValue === true) return undefined;
  const options = toOptions(field.allowedValues);
  const kind = kindFor(fieldId, field.schema ?? {}, options.length > 0);
  if (kind === 'unsupported' && !required) return undefined;
  const form: FormField = { fieldId, name: field.name ?? fieldId, required, kind };
  if (kind === 'select' || kind === 'multiselect') form.options = options;
  const defaultValue = prefillFor(form, commit);
  if (defaultValue !== undefined) form.defaultValue = defaultValue;
  return form;
}

export function toFormFields(rawFields: unknown[], prefill: CommitPrefill): FormField[] {
  return rawFields.flatMap((raw) => toFormField(raw, prefill) ?? []);
}

const isEmpty = (value: string | string[] | undefined): boolean =>
  value === undefined || (Array.isArray(value) ? value.length === 0 : value.trim() === '');

const splitLabels = (value: string | string[]): string[] =>
  (Array.isArray(value) ? value : [value]).flatMap((part) => part.split(/[\s,]+/)).filter((label) => label !== '');

function chosenOptions(field: FormField, value: string | string[]): string[] {
  const ids = Array.isArray(value) ? value : [value];
  const known = new Set((field.options ?? []).map((option) => option.id));
  const unknown = ids.find((id) => !known.has(id));
  if (unknown !== undefined) throw new TracebindError('invalid_option', `Choose a valid option for ${field.name}.`);
  return ids;
}

function convert(field: FormField, value: string | string[]): unknown {
  const text = Array.isArray(value) ? value.join(' ') : value.trim();
  switch (field.kind) {
    case 'paragraph':
      return plainTextToAdf(text);
    case 'number': {
      const number = Number(text);
      if (Number.isNaN(number)) throw new TracebindError('invalid_number', `${field.name} must be a number.`);
      return number;
    }
    case 'date':
      if (!DATE_PATTERN.test(text)) throw new TracebindError('invalid_date', `${field.name} must be a date like 2026-12-31.`);
      return text;
    case 'select':
      return { id: chosenOptions(field, value)[0] };
    case 'multiselect':
      return chosenOptions(field, value).map((id) => ({ id }));
    case 'labels':
      return splitLabels(value);
    default:
      return text;
  }
}

function fieldValue(field: FormField, value: string | string[] | undefined): { present: boolean; value?: unknown } {
  if (field.kind === 'unsupported') {
    if (field.required) throw new TracebindError('unsupported_field', unsupportedMessage(field.name));
    return { present: false };
  }
  if (isEmpty(value)) {
    if (field.required) throw new TracebindError('missing_field', `${field.name} is required.`);
    return { present: false };
  }
  return { present: true, value: convert(field, value as string | string[]) };
}

export function toIssueFields(formFields: FormField[], values: FormValues, projectKey: string, issueTypeId: string): Record<string, unknown> {
  const fields: Record<string, unknown> = { project: { key: projectKey }, issuetype: { id: issueTypeId } };
  for (const field of formFields) {
    const result = fieldValue(field, values[field.fieldId]);
    if (result.present) fields[field.fieldId] = result.value;
  }
  return fields;
}
