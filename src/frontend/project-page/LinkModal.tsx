import React, { useEffect, useState } from 'react';
import {
  Button,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalTransition,
  RadioGroup,
  Spinner,
  Stack,
  Text,
  Textfield,
} from '@forge/react';
import type { CommitRow, Suggestion, SuggestionSet } from '../../shared/types';
import { formatSuggestion } from './format';
import { ErrorBanner } from './Feedback';
import { call, useAction } from './hooks';

const OTHER = '__other__';
const TOP_SUGGESTIONS = 3;

interface Props {
  row: CommitRow;
  onClose: () => void;
  onDone: () => void;
}

function useTopSuggestions(id: string) {
  const [state, setState] = useState<{ loading: boolean; items: Suggestion[]; source?: SuggestionSet['source']; error?: string }>({ loading: true, items: [] });
  useEffect(() => {
    void call<SuggestionSet>('getSuggestions', { id }).then((result) => {
      setState(result.ok ? { loading: false, source: result.data.source, items: result.data.items.slice(0, TOP_SUGGESTIONS) } : { loading: false, items: [], error: result.error });
    });
  }, [id]);
  return state;
}

export const LinkModal = ({ row, onClose, onDone }: Props) => {
  const suggestions = useTopSuggestions(row.id);
  const [choice, setChoice] = useState<string | undefined>(row.resolvedIssueKey ? OTHER : undefined);
  const [typedKey, setTypedKey] = useState(row.resolvedIssueKey ?? '');
  const link = useAction('linkCommit', onDone);

  const selected = choice ?? (!suggestions.loading && suggestions.items.length === 0 ? OTHER : undefined);
  const target = selected === OTHER ? typedKey.trim().toUpperCase() : selected;
  const options = [
    ...suggestions.items.map((s) => ({ name: 'issue', value: s.issueKey, label: `${formatSuggestion(s, suggestions.source)} — ${s.reason}` })),
    { name: 'issue', value: OTHER, label: 'Another issue key' },
  ];

  return (
    <ModalTransition>
      <Modal onClose={onClose}>
        <ModalHeader>
          <ModalTitle>{`Link ${row.shortHash} to an issue`}</ModalTitle>
        </ModalHeader>
        <ModalBody>
          <Stack space="space.150">
            <Text>{row.firstLine}</Text>
            {suggestions.loading ? <Spinner label="Finding likely issues" /> : null}
            {suggestions.error ? <ErrorBanner message={suggestions.error} title="Could not load suggestions" /> : null}
            {suggestions.loading ? null : (
              <RadioGroup name="issue" value={selected} options={options} onChange={(e) => setChoice(String(e.target.value))} />
            )}
            {selected === OTHER ? (
              <Textfield name="issueKey" placeholder="SHOP-12" value={typedKey} onChange={(e) => setTypedKey(String(e.target.value ?? ''))} />
            ) : null}
            {link.error ? <ErrorBanner message={link.error} title="Could not link the commit" /> : null}
          </Stack>
        </ModalBody>
        <ModalFooter>
          <Button appearance="subtle" onClick={onClose}>
            Cancel
          </Button>
          <Button appearance="primary" isDisabled={!target || link.busy} onClick={() => void link.run({ id: row.id, issueKey: target })}>
            {link.busy ? 'Linking…' : target ? `Link commit to ${target}` : 'Link commit'}
          </Button>
        </ModalFooter>
      </Modal>
    </ModalTransition>
  );
};
