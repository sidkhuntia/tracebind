import React from 'react';
import {
  Button,
  ButtonGroup,
  DynamicTable,
  Link,
  Lozenge,
  Stack,
  Text,
} from '@forge/react';
import type { CommitRow } from '../../shared/types';
import type { CommitTab } from '../../resolvers/types';
import { formatDate, formatSuggestion } from './format';
import { type SuggestState, useSuggestions } from './useSuggestions';

const ROWS_PER_PAGE = 20;
const EMPTY_VIEW: Record<CommitTab, string> = {
  untracked: 'Nothing to fix. Every scanned commit has a Jira issue, or none have been scanned yet. Connect a repo in Settings.',
  ignored: 'No ignored commits.',
  resolved: 'No commits have been linked or turned into tickets yet.',
};

interface Props {
  tab: CommitTab;
  rows: CommitRow[];
  busyId?: string;
  onIgnore: (row: CommitRow) => void;
  onRestore: (row: CommitRow) => void;
  onLink: (row: CommitRow) => void;
  onCreate: (row: CommitRow) => void;
}

const header = (labels: string[]) => ({
  cells: labels.map((label) => ({ key: label, content: label })),
});

function statusCell(row: CommitRow) {
  if (row.status === 'mistyped') {
    return (
      <Stack space="space.050">
        <Lozenge appearance="moved">{`Mistyped: ${row.badKeys[0] ?? 'key'}`}</Lozenge>
        {row.keyHint ? <Text>{`Did you mean ${row.keyHint}?`}</Text> : null}
      </Stack>
    );
  }
  return <Lozenge appearance="default">No key</Lozenge>;
}

// A plain render function, not a component with hooks: DynamicTable calls cell components as
// functions, so cells must stay hook-free (see useSuggestions for the full story).
function suggestedCell(state: SuggestState, onSuggest: () => void) {
  if (state.suggestion) return <Text>{formatSuggestion(state.suggestion, state.source)}</Text>;
  if (state.empty) return <Text>No match found</Text>;
  return (
    <Stack space="space.050">
      <Button spacing="compact" isDisabled={state.busy} onClick={onSuggest}>
        {state.busy ? 'Finding…' : 'Suggest'}
      </Button>
      {state.error ? <Text>{state.error}</Text> : null}
    </Stack>
  );
}

export const CommitTable = ({ tab, rows, busyId, onIgnore, onRestore, onLink, onCreate }: Props) => {
  const suggestions = useSuggestions();

  const actions = (row: CommitRow) => {
    const disabled = busyId === row.id;
    if (tab === 'ignored') {
      return (
        <Button spacing="compact" isDisabled={disabled} onClick={() => onRestore(row)}>
          Restore
        </Button>
      );
    }
    return (
      <ButtonGroup label="Commit actions">
        <Button spacing="compact" isDisabled={disabled} onClick={() => onLink(row)}>
          Link
        </Button>
        <Button spacing="compact" isDisabled={disabled} onClick={() => onCreate(row)}>
          Create ticket
        </Button>
        <Button spacing="compact" isDisabled={disabled} onClick={() => onIgnore(row)}>
          Ignore
        </Button>
      </ButtonGroup>
    );
  };

  const labels = {
    untracked: ['Commit', 'Message', 'Repo', 'Author', 'Date', 'Status', 'Suggested issue', 'Actions'],
    ignored: ['Commit', 'Message', 'Repo', 'Author', 'Date', 'Status', 'Actions'],
    resolved: ['Commit', 'Message', 'Repo', 'Author', 'Date', 'Issue'],
  }[tab];

  const cellsFor = (row: CommitRow) => {
    const base = [
      <Link href={row.url} openNewTab>{row.shortHash}</Link>,
      <Text>{row.firstLine}</Text>,
      <Text>{row.repo}</Text>,
      <Text>{row.authorName}</Text>,
      <Text>{formatDate(row.date)}</Text>,
    ];
    if (tab === 'resolved') {
      const key = row.resolvedIssueKey;
      return [...base, key ? (
        <Stack space="space.050">
          <Link href={`/browse/${key}`} openNewTab>{key}</Link>
          {row.resolution === 'created' ? (
            <Button spacing="compact" onClick={() => onLink(row)}>Link</Button>
          ) : null}
        </Stack>
      ) : <Text>Unknown</Text>];
    }
    if (tab === 'ignored') return [...base, statusCell(row), actions(row)];
    return [...base, statusCell(row), suggestedCell(suggestions.stateFor(row), () => void suggestions.suggest(row)), actions(row)];
  };

  const tableRows = rows.map((row) => ({
    key: row.id,
    cells: cellsFor(row).map((content, index) => ({ key: `${row.id}-${index}`, content })),
  }));

  return (
    <>
      <DynamicTable head={header(labels)} rows={tableRows} rowsPerPage={ROWS_PER_PAGE} emptyView={<Text>{EMPTY_VIEW[tab]}</Text>} />
    </>
  );
};
