import React, { useEffect, useState } from 'react';
import {
  Button,
  Label,
  Link,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalTransition,
  RequiredAsterisk,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Text,
} from '@forge/react';
import type { CommitRow } from '../../shared/types';
import { ErrorBanner } from './Feedback';
import { FieldInput } from './FieldInput';
import type { FieldValue } from './FieldInput';
import { call, useAction } from './hooks';
import { initialValues, unsupportedRequired } from './ticket-form';
import type { CreateForm, CreatedTicket } from './ticket-form';

interface Props {
  row: CommitRow;
  onClose: () => void;
  onDone: () => void;
}

interface FormState { form?: CreateForm; error?: string; loading: boolean }

function useCreateForm(id: string) {
  const [state, setState] = useState<FormState>({ loading: true });
  const [values, setValues] = useState<Record<string, FieldValue>>({});

  const load = async (issueTypeId?: string) => {
    setState((previous) => ({ ...previous, loading: true }));
    const result = await call<CreateForm>('getCreateForm', { id, ...(issueTypeId ? { issueTypeId } : {}) });
    if (result.ok) setValues(initialValues(result.data.fields));
    setState((previous) => (result.ok ? { form: result.data, loading: false } : { form: previous.form, error: result.error, loading: false }));
  };

  useEffect(() => {
    void load();
  }, [id]);

  return { state, values, setValues, load };
}

interface FieldsProps {
  form: CreateForm;
  values: Record<string, FieldValue>;
  isLoading: boolean;
  blocked: { fieldId: string; message: string }[];
  onType: (issueTypeId: string) => void;
  onValue: (fieldId: string, value: FieldValue) => void;
}

const TicketFields = ({ form, values, isLoading, blocked, onType, onValue }: FieldsProps) => {
  const typeOptions = form.issueTypes.map((type) => ({ label: type.name, value: type.id }));
  return (
    <>
      <Label labelFor="issue-type">Issue type</Label>
      <Select
        inputId="issue-type"
        isDisabled={isLoading}
        options={typeOptions}
        value={typeOptions.find((option) => option.value === form.issueTypeId)}
        onChange={(option: { value: string }) => onType(option.value)}
      />
      {blocked.length > 0 ? (
        <SectionMessage appearance="warning" title="Create this ticket in Jira">
          {blocked.map((field) => (
            <Text key={field.fieldId}>{field.message}</Text>
          ))}
          <Link href={form.jiraCreateUrl} openNewTab>
            Open Jira create screen
          </Link>
        </SectionMessage>
      ) : null}
      {form.fields
        .filter((field) => field.kind !== 'unsupported')
        .map((field) => (
          <Stack key={field.fieldId} space="space.050">
            <Label labelFor={field.fieldId}>
              {field.name}
              {field.required ? <RequiredAsterisk /> : null}
            </Label>
            <FieldInput field={field} value={values[field.fieldId]} onChange={(next) => onValue(field.fieldId, next)} />
          </Stack>
        ))}
    </>
  );
};

export const CreateTicketModal = ({ row, onClose, onDone }: Props) => {
  const { state, values, setValues, load } = useCreateForm(row.id);
  const [created, setCreated] = useState<CreatedTicket | undefined>();
  const create = useAction<CreatedTicket>('createTicket', (result) => {
    if (result.warning) setCreated(result);
    else onDone();
  });
  const { form } = state;
  const blocked = form ? unsupportedRequired(form.fields) : [];

  return (
    <ModalTransition>
      <Modal onClose={created ? onDone : onClose}>
        <ModalHeader>
          <ModalTitle>{`Create ticket for ${row.shortHash}`}</ModalTitle>
        </ModalHeader>
        <ModalBody>
          {created?.warning ? (
            <SectionMessage appearance="warning" title="Ticket created">
              <Text>{created.warning}</Text>
            </SectionMessage>
          ) : (
            <Stack space="space.150">
              {state.loading && !form ? <Spinner label="Loading the create form" /> : null}
              {state.error ? <ErrorBanner message={state.error} title="Could not load the create form" /> : null}
              {form ? (
                <TicketFields
                  form={form}
                  values={values}
                  isLoading={state.loading}
                  blocked={blocked}
                  onType={(typeId) => void load(typeId)}
                  onValue={(fieldId, next) => setValues((previous) => ({ ...previous, [fieldId]: next }))}
                />
              ) : null}
              {create.error ? <ErrorBanner message={create.error} title="Could not create the ticket" /> : null}
            </Stack>
          )}
        </ModalBody>
        <ModalFooter>
          {created ? (
            <Button appearance="primary" onClick={onDone}>
              Close
            </Button>
          ) : (
            <>
              <Button appearance="subtle" onClick={onClose}>
                Cancel
              </Button>
              <Button
                appearance="primary"
                isDisabled={!form || state.loading || create.busy || blocked.length > 0}
                onClick={() => void create.run({ id: row.id, issueTypeId: form?.issueTypeId, values })}
              >
                {create.busy ? 'Creating…' : 'Create ticket'}
              </Button>
            </>
          )}
        </ModalFooter>
      </Modal>
    </ModalTransition>
  );
};
