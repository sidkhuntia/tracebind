import React, { useEffect, useState } from 'react';
import {
  Button,
  Checkbox,
  DynamicTable,
  Inline,
  Link,
  Lozenge,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalTransition,
  SectionMessage,
  Spinner,
  Stack,
  Text,
} from '@forge/react';
import type { MatchCandidate } from '../../resolvers/types';
import { type BulkOutcome, linkInChunks, summarize } from './bulk';
import { ErrorBanner } from './Feedback';
import { confidenceAppearance, sourceLabel } from './format';
import { call } from './hooks';

const HEAD = {
  cells: ['', 'Commit', 'Suggested issue', 'Match'].map((label) => ({ key: label || 'select', content: label })),
};

interface Props {
  onClose: () => void;
  // Called when the dialog closes after linking, so the page can refresh its rows and counts.
  onDone: () => void;
}

type Phase = 'select' | 'linking' | 'done';

// Hook-free cell renderers: the candidate table is a DynamicTable, so its cells must not use hooks.
function commitCell(c: MatchCandidate) {
  return (
    <Stack space="space.050">
      <Text>{`${c.shortHash} · ${c.firstLine}`}</Text>
      {c.agent ? <Lozenge appearance="discovery">{c.agent}</Lozenge> : null}
    </Stack>
  );
}

function issueCell(c: MatchCandidate) {
  return (
    <Stack space="space.050">
      <Link href={`/browse/${c.issueKey}`} openNewTab>{c.issueKey}</Link>
      <Text>{c.summary}</Text>
    </Stack>
  );
}

function matchCell(c: MatchCandidate) {
  return (
    <Stack space="space.050">
      <Lozenge appearance={confidenceAppearance(c.confidence)}>{`${Math.round(c.confidence)}%`}</Lozenge>
      <Text size="small">{sourceLabel(c.source) ?? ''}</Text>
    </Stack>
  );
}

export const BulkLinkModal = ({ onClose, onDone }: Props) => {
  const [candidates, setCandidates] = useState<MatchCandidate[] | undefined>();
  const [loadError, setLoadError] = useState<string | undefined>();
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [phase, setPhase] = useState<Phase>('select');
  const [outcome, setOutcome] = useState<BulkOutcome | undefined>();

  useEffect(() => {
    void call<MatchCandidate[]>('listMatchCandidates').then((result) => {
      if (!result.ok) {
        setLoadError(result.error);
        return;
      }
      setCandidates(result.data);
      setSelected(Object.fromEntries(result.data.map((c) => [c.id, true])));
    });
  }, []);

  const chosen = (candidates ?? []).filter((c) => selected[c.id]);

  const link = async () => {
    setPhase('linking');
    setOutcome(await linkInChunks(chosen));
    setPhase('done');
  };

  const setAll = (value: boolean) => setSelected(Object.fromEntries((candidates ?? []).map((c) => [c.id, value])));

  const rows = (candidates ?? []).map((c) => ({
    key: c.id,
    cells: [
      {
        key: `${c.id}-select`,
        content: (
          <Checkbox
            label=""
            aria-label={`Select ${c.shortHash}`}
            isChecked={Boolean(selected[c.id])}
            onChange={() => setSelected((previous) => ({ ...previous, [c.id]: !previous[c.id] }))}
          />
        ),
      },
      { key: `${c.id}-commit`, content: commitCell(c) },
      { key: `${c.id}-issue`, content: issueCell(c) },
      { key: `${c.id}-match`, content: matchCell(c) },
    ],
  }));

  const hashes = Object.fromEntries((candidates ?? []).map((c) => [c.id, c.shortHash]));
  const allFailed = outcome !== undefined && outcome.linked === 0 && outcome.failures.length > 0;

  return (
    <ModalTransition>
      <Modal onClose={phase === 'done' ? onDone : onClose} width="large">
        <ModalHeader>
          <ModalTitle>Review ready matches</ModalTitle>
        </ModalHeader>
        <ModalBody>
          <Stack space="space.150">
            {phase === 'done' && outcome ? (
              <SectionMessage appearance={allFailed ? 'error' : outcome.failures.length > 0 ? 'warning' : 'success'} title={allFailed ? 'Nothing was linked' : 'Linking finished'}>
                <Text>{summarize(outcome, hashes)}</Text>
              </SectionMessage>
            ) : null}
            {phase !== 'done' && !candidates && !loadError ? <Spinner label="Loading ready matches" /> : null}
            {loadError ? <ErrorBanner message={loadError} title="Could not load ready matches" /> : null}
            {phase !== 'done' && candidates && candidates.length === 0 ? <Text>No ready matches right now. Close this and reload the page.</Text> : null}
            {phase !== 'done' && candidates && candidates.length > 0 ? (
              <>
                <Text>Each commit below has a strong suggested issue. Untick any you want to check yourself.</Text>
                <Inline space="space.100">
                  <Button spacing="compact" isDisabled={phase === 'linking'} onClick={() => setAll(true)}>Select all</Button>
                  <Button spacing="compact" isDisabled={phase === 'linking'} onClick={() => setAll(false)}>Select none</Button>
                </Inline>
                <DynamicTable head={HEAD} rows={rows} rowsPerPage={10} />
              </>
            ) : null}
          </Stack>
        </ModalBody>
        <ModalFooter>
          {phase === 'done' ? (
            <Button appearance="primary" onClick={onDone}>Close</Button>
          ) : (
            <>
              <Button appearance="subtle" isDisabled={phase === 'linking'} onClick={onClose}>Cancel</Button>
              <Button appearance="primary" isDisabled={chosen.length === 0 || phase === 'linking'} onClick={() => void link()}>
                {phase === 'linking' ? 'Linking…' : `Link selected (${chosen.length})`}
              </Button>
            </>
          )}
        </ModalFooter>
      </Modal>
    </ModalTransition>
  );
};
