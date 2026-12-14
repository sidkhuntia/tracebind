import React from 'react';
import { Button, Inline, Select, Stack, Textfield } from '@forge/react';
import { plural } from './format';
import { STATUS_FILTER_OPTIONS, type StatusFilter } from './filters';

interface Props {
  status: StatusFilter;
  query: string;
  readyToLink: number;
  onStatus: (status: StatusFilter) => void;
  onQuery: (query: string) => void;
  onReview: () => void;
}

// Filters and the bulk-link entry point above the Untracked table. All state lives in CommitTab.
export const UntrackedToolbar = ({ status, query, readyToLink, onStatus, onQuery, onReview }: Props) => (
  <Stack space="space.100">
    {readyToLink > 0 ? (
      <Inline>
        <Button appearance="primary" onClick={onReview}>
          {`Review ${plural(readyToLink, 'ready match', 'ready matches')}`}
        </Button>
      </Inline>
    ) : null}
    <Inline space="space.100" alignBlock="center">
      <Select
        inputId="status-filter"
        aria-label="Filter by status"
        options={STATUS_FILTER_OPTIONS}
        value={STATUS_FILTER_OPTIONS.find((option) => option.value === status)}
        onChange={(option: { value: StatusFilter }) => onStatus(option.value)}
      />
      <Textfield
        name="commit-search"
        aria-label="Search commits"
        placeholder="Search message, author or hash"
        value={query}
        onChange={(e) => onQuery(String(e.target.value ?? ''))}
      />
    </Inline>
  </Stack>
);
