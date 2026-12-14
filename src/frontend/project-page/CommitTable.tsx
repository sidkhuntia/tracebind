import React from 'react';
import {
  Button,
  ButtonGroup,
  DynamicTable,
  Inline,
  Link,
  Lozenge,
  Stack,
  Text,
} from '@forge/react';
import type { CommitRow } from '../../shared/types';
import { WAIVE_REASON_LABELS } from '../../shared/types';
import type { CommitTab } from '../../resolvers/types';
import { QUICK_LINK_CONFIDENCE, confidenceAppearance, formatDate, sourceLabel } from './format';
import { type SuggestState, useSuggestions } from './useSuggestions';

const ROWS_PER_PAGE = 20;

interface Props {
  tab: CommitTab;
  rows: CommitRow[];
  busyId?: string;
  onWaive: (row: CommitRow) => void;
  onRestore: (row: CommitRow) => void;
  /** Opens the dialog to pick another issue. */
  onLink: (row: CommitRow) => void;
  /** Links straight to the suggested issue, no dialog. */
  onLinkTo: (row: CommitRow, issueKey: string) => void;
  onCreate: (row: CommitRow) => void;
}

const header = (labels: string[]) => ({
  cells: labels.map((label) => ({ key: label, content: label })),
});

// Every function below that ends up in a table cell is a plain render function with no hooks:
// DynamicTable calls cell components as functions, so a hook here would become a hook of the table
// (see useSuggestions for the full story). State lives in CommitTable and in CommitTab.

export function statusCell(row: CommitRow) {
  const lozenge =
    row.status === 'mistyped' ? (
      <Lozenge appearance="moved">{`Mistyped: ${row.badKeys[0] ?? 'key'}`}</Lozenge>
    ) : (
      <Lozenge appearance="default">No key</Lozenge>
    );
  const why = row.flagReason ?? (row.keyHint ? `Did you mean ${row.keyHint}?` : undefined);
  return (
    <Stack space="space.050">
      {lozenge}
      {why ? <Text size="small">{why}</Text> : null}
    </Stack>
  );
}

export function authorCell(row: CommitRow) {
  if (!row.agent) return <Text>{row.authorName}</Text>;
  return (
    <Stack space="space.050">
      <Text>{row.authorName}</Text>
      <Lozenge appearance="discovery">{row.agent}</Lozenge>
    </Stack>
  );
}

export function suggestedCell(row: CommitRow, state: SuggestState, onSuggest: () => void) {
  const top = state.suggestion;
  if (top) {
    const source = sourceLabel(state.source);
    return (
      <Stack space="space.050">
        <Inline space="space.100" alignBlock="center">
          <Link href={`/browse/${top.issueKey}`} openNewTab>{top.issueKey}</Link>
          <Lozenge appearance={confidenceAppearance(top.confidence)}>{`${Math.round(top.confidence)}%`}</Lozenge>
        </Inline>
        <Text>{top.summary}</Text>
        <Text size="small">{[source, top.reason].filter(Boolean).join(' · ')}</Text>
      </Stack>
    );
  }
  if (state.empty || (row.suggestionCount === 0 && !state.busy)) return <Text>No match found</Text>;
  return (
    <Stack space="space.050">
      <Button spacing="compact" isDisabled={state.busy} onClick={onSuggest}>
        {state.busy ? 'Finding…' : 'Suggest'}
      </Button>
      {state.error ? <Text>{state.error}</Text> : null}
    </Stack>
  );
}

export function waivedCell(row: CommitRow) {
  if (!row.waiveReason) return <Text>No reason recorded</Text>;
  return (
    <Stack space="space.050">
      <Lozenge appearance="default">{WAIVE_REASON_LABELS[row.waiveReason] ?? row.waiveReason}</Lozenge>
      {row.waiveNote ? <Text size="small">{row.waiveNote}</Text> : null}
    </Stack>
  );
}

const LABELS: Record<CommitTab, string[]> = {
  untracked: ['Commit', 'Message', 'Repo', 'Author', 'Date', 'Status', 'Suggested issue', 'Actions'],
  ignored: ['Commit', 'Message', 'Repo', 'Author', 'Date', 'Waived as', 'Actions'],
  resolved: ['Commit', 'Message', 'Repo', 'Author', 'Date', 'Issue'],
};

export const CommitTable = ({ tab, rows, busyId, onWaive, onRestore, onLink, onLinkTo, onCreate }: Props) => {
  const suggestions = useSuggestions();

  const untrackedActions = (row: CommitRow) => {
    const disabled = busyId === row.id;
    const top = suggestions.stateFor(row).suggestion;
    // A confident suggestion wins; otherwise a mistyped key's hint ("shop-3" → SHOP-3) is a verified issue.
    const quick = top && top.confidence >= QUICK_LINK_CONFIDENCE ? top.issueKey : row.keyHint;
    return (
      <Stack space="space.050">
        {quick ? (
          <Button appearance="primary" spacing="compact" isDisabled={disabled} onClick={() => onLinkTo(row, quick)}>
            {disabled ? 'Linking…' : `Link to ${quick}`}
          </Button>
        ) : null}
        <ButtonGroup label="Commit actions">
          <Button spacing="compact" isDisabled={disabled} onClick={() => onLink(row)}>
            {quick ? 'Other issue…' : 'Link'}
          </Button>
          <Button spacing="compact" isDisabled={disabled} onClick={() => onCreate(row)}>
            Create ticket
          </Button>
          <Button spacing="compact" isDisabled={disabled} onClick={() => onWaive(row)}>
            Waive
          </Button>
        </ButtonGroup>
      </Stack>
    );
  };

  const cellsFor = (row: CommitRow) => {
    const base = [
      <Link href={row.url} openNewTab>{row.shortHash}</Link>,
      <Text>{row.firstLine}</Text>,
      <Text>{row.repo}</Text>,
      authorCell(row),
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
    if (tab === 'ignored') {
      return [...base, waivedCell(row), (
        <Button spacing="compact" isDisabled={busyId === row.id} onClick={() => onRestore(row)}>
          Restore
        </Button>
      )];
    }
    return [
      ...base,
      statusCell(row),
      suggestedCell(row, suggestions.stateFor(row), () => void suggestions.suggest(row)),
      untrackedActions(row),
    ];
  };

  const tableRows = rows.map((row) => ({
    key: row.id,
    cells: cellsFor(row).map((content, index) => ({ key: `${row.id}-${index}`, content })),
  }));

  return <DynamicTable head={header(LABELS[tab])} rows={tableRows} rowsPerPage={ROWS_PER_PAGE} emptyView={<Text>No commits to show.</Text>} />;
};
