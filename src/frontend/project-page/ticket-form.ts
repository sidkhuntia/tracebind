import type { CreateForm, CreatedTicket } from '../../linking/create-issue';
import { unsupportedMessage } from '../../linking/createmeta';
import type { FormField } from '../../shared/types';
import type { FieldValue } from './FieldInput';

export type { CreateForm, CreatedTicket };

export function initialValues(fields: FormField[]): Record<string, FieldValue> {
  const values: Record<string, FieldValue> = {};
  for (const field of fields) {
    const preset = field.defaultValue;
    if (preset === undefined) continue;
    values[field.fieldId] = field.kind === 'labels' && Array.isArray(preset) ? preset.join(' ') : preset;
  }
  return values;
}

export function unsupportedRequired(fields: FormField[]): { fieldId: string; message: string }[] {
  return fields
    .filter((field) => field.kind === 'unsupported' && field.required)
    .map((field) => ({ fieldId: field.fieldId, message: unsupportedMessage(field.name) }));
}
