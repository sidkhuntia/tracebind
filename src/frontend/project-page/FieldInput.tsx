import React from 'react';
import { DatePicker, Select, TextArea, Textfield } from '@forge/react';
import type { FormField } from '../../shared/types';

export type FieldValue = string | string[];

interface Props {
  field: FormField;
  value: FieldValue | undefined;
  onChange: (value: FieldValue) => void;
}

interface Option { label: string; value: string }

const asText = (value: FieldValue | undefined): string => (Array.isArray(value) ? value.join(' ') : (value ?? ''));
const toOption = (option: { id: string; label: string }): Option => ({ label: option.label, value: option.id });

function selectedIds(selection: unknown): string[] {
  const items = Array.isArray(selection) ? selection : selection ? [selection] : [];
  return items.map((item) => String((item as Option).value));
}

export const FieldInput = ({ field, value, onChange }: Props) => {
  const text = asText(value);
  const options = (field.options ?? []).map(toOption);
  switch (field.kind) {
    case 'paragraph':
      return <TextArea id={field.fieldId} name={field.fieldId} value={text} onChange={(e) => onChange(String(e.target.value ?? ''))} />;
    case 'date':
      return <DatePicker id={field.fieldId} value={text} onChange={(next: string) => onChange(next)} />;
    case 'select':
      return (
        <Select
          inputId={field.fieldId}
          options={options}
          value={options.find((option) => option.value === text)}
          isClearable={!field.required}
          onChange={(selection: unknown) => onChange(selectedIds(selection)[0] ?? '')}
        />
      );
    case 'multiselect':
      return (
        <Select
          inputId={field.fieldId}
          isMulti
          options={options}
          value={options.filter((option) => Array.isArray(value) && value.includes(option.value))}
          onChange={(selection: unknown) => onChange(selectedIds(selection))}
        />
      );
    default:
      return (
        <Textfield
          id={field.fieldId}
          name={field.fieldId}
          type={field.kind === 'number' ? 'number' : 'text'}
          placeholder={field.kind === 'labels' ? 'Separate labels with spaces' : undefined}
          value={text}
          onChange={(e) => onChange(String(e.target.value ?? ''))}
        />
      );
  }
};
