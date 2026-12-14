import React, { useState } from 'react';
import {
  Button,
  Label,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalTransition,
  Select,
  Stack,
  Text,
  TextArea,
} from '@forge/react';
import { WAIVE_NOTE_MAX, WAIVE_REASONS, WAIVE_REASON_LABELS } from '../../shared/types';
import type { CommitRow, WaiveReason } from '../../shared/types';
import { ErrorBanner } from './Feedback';
import { useAction } from './hooks';

const REASON_OPTIONS = WAIVE_REASONS.map((reason) => ({ label: WAIVE_REASON_LABELS[reason], value: reason }));

interface Props {
  row: CommitRow;
  onClose: () => void;
  onDone: (row: CommitRow) => void;
}

// Waiving marks a commit as intentionally having no issue, with a reason that shows in the Waived tab.
export const WaiveModal = ({ row, onClose, onDone }: Props) => {
  const [reason, setReason] = useState<WaiveReason>('other');
  const [note, setNote] = useState('');
  const waive = useAction('ignoreCommit', () => onDone(row));
  const remaining = WAIVE_NOTE_MAX - note.length;

  return (
    <ModalTransition>
      <Modal onClose={onClose}>
        <ModalHeader>
          <ModalTitle>{`Waive ${row.shortHash}`}</ModalTitle>
        </ModalHeader>
        <ModalBody>
          <Stack space="space.150">
            <Text>{row.firstLine}</Text>
            <Label labelFor="waive-reason">Reason</Label>
            <Select
              inputId="waive-reason"
              options={REASON_OPTIONS}
              value={REASON_OPTIONS.find((option) => option.value === reason)}
              onChange={(option: { value: WaiveReason }) => setReason(option.value)}
            />
            <Label labelFor="waive-note">Note (optional)</Label>
            <TextArea
              id="waive-note"
              name="note"
              value={note}
              maxLength={WAIVE_NOTE_MAX}
              placeholder="Why does this commit not need an issue?"
              onChange={(e) => setNote(String(e.target.value ?? '').slice(0, WAIVE_NOTE_MAX))}
            />
            <Text size="small">{`${remaining} characters left`}</Text>
            {waive.error ? <ErrorBanner message={waive.error} title="Could not waive the commit" /> : null}
          </Stack>
        </ModalBody>
        <ModalFooter>
          <Button appearance="subtle" onClick={onClose}>
            Cancel
          </Button>
          <Button
            appearance="primary"
            isDisabled={waive.busy}
            onClick={() => void waive.run({ id: row.id, reason, ...(note.trim() ? { note: note.trim() } : {}) })}
          >
            {waive.busy ? 'Waiving…' : 'Waive commit'}
          </Button>
        </ModalFooter>
      </Modal>
    </ModalTransition>
  );
};
