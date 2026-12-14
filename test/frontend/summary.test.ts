import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { Overview, RepoStatus } from '../../src/resolvers/types';
import { all, has, render, texts } from './helpers';

(globalThis as { __bridge?: unknown }).__bridge = { callBridge: vi.fn() };

const { Summary } = await import('../../src/frontend/project-page/Summary');
const { ScanStatus } = await import('../../src/frontend/project-page/ScanStatus');
const { SetupGuide } = await import('../../src/frontend/project-page/SetupGuide');

function overview(over: Partial<Overview> = {}, counts: Partial<Overview['counts']> = {}): Overview {
  return {
    projectKey: 'SHOP',
    repos: [],
    counts: { untracked: 12, mistyped: 3, nokey: 9, aiAuthored: 4, readyToLink: 5, ...counts },
    countsCapped: false,
    accuracy: { decided: 0, topMatch: 0 },
    isAdmin: true,
    ...over,
  };
}

describe('Summary', () => {
  it('shows one lozenge per non-zero count', () => {
    const r = render(createElement(Summary, { overview: overview() }));
    expect(texts(r, 'Lozenge')).toEqual(['12 to review', '5 ready to link', '3 mistyped', '4 written by AI agents']);
  });

  it('leaves out zero counts and says when there is nothing to review', () => {
    const r = render(createElement(Summary, { overview: overview({}, { untracked: 0, mistyped: 0, nokey: 0, aiAuthored: 0, readyToLink: 0 }) }));
    expect(texts(r, 'Lozenge')).toEqual(['Nothing to review']);
  });

  it('shows accuracy only after three decisions', () => {
    const few = render(createElement(Summary, { overview: overview({ accuracy: { decided: 2, topMatch: 2 } }) }));
    expect(texts(few, 'Text')).toEqual([]);
    const enough = render(createElement(Summary, { overview: overview({ accuracy: { decided: 8, topMatch: 6 } }) }));
    expect(texts(enough, 'Text')).toEqual(['Top suggestion was right in 6 of 8 decisions']);
  });

  it('notes when counts are capped', () => {
    const r = render(createElement(Summary, { overview: overview({ countsCapped: true, accuracy: { decided: 3, topMatch: 1 } }) }));
    expect(texts(r, 'Text')).toEqual(['Top suggestion was right in 1 of 3 decisions · Counting the newest 500 commits']);
  });
});

describe('ScanStatus', () => {
  const repo = (slug: string, running: boolean, processed = 0): RepoStatus => ({
    workspace: 'acme', slug, connectedAt: '2026-12-01T00:00:00Z', scan: { running, processed },
  });

  it('shows nothing when no scan is running', () => {
    expect(render(createElement(ScanStatus, { repos: [repo('shop', false)] })).toJSON()).toBeNull();
  });

  it('shows an indeterminate progress bar with the processed count for each running repo', () => {
    const r = render(createElement(ScanStatus, { repos: [repo('shop', true, 120), repo('api', false), repo('web', true, 1)] }));
    expect(texts(r, 'Text')).toEqual([
      'Scanning acme/shop… 120 commits processed so far',
      'Scanning acme/web… 1 commit processed so far',
    ]);
    expect(all(r, 'ProgressBar')).toHaveLength(2);
  });
});

describe('SetupGuide', () => {
  it('shows the three steps and the connect form for admins', () => {
    const r = render(createElement(SetupGuide, { projectKey: 'SHOP', isAdmin: true, onChanged: () => {} }));
    expect(texts(r, 'Heading')).toEqual(['Set up Tracebind', 'Connect a Bitbucket repository', 'Scan its history', 'Review untracked commits']);
    expect(has(r, 'Button', 'Connect repo')).toBe(true);
  });

  it('asks non-admins to contact an admin', () => {
    const r = render(createElement(SetupGuide, { projectKey: 'SHOP', isAdmin: false, onChanged: () => {} }));
    expect(has(r, 'Text', 'Ask a project admin to connect a repository.')).toBe(true);
    expect(has(r, 'Button', 'Connect repo')).toBe(false);
  });
});
