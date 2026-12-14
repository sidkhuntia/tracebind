import React from 'react';
import { Inline, Lozenge, Stack, Text } from '@forge/react';
import type { Overview } from '../../resolvers/types';
import { COUNT_RECORD_CAP } from './format';

// One compact line of counts above the tabs. Zero counts are left out so the line stays short.
export const Summary = ({ overview }: { overview: Overview }) => {
  const { counts, accuracy, countsCapped } = overview;
  const decided = accuracy.decided >= 3 ? accuracy : undefined;
  return (
    <Stack space="space.050">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Lozenge appearance={counts.untracked > 0 ? 'inprogress' : 'success'}>
          {counts.untracked > 0 ? `${counts.untracked} to review` : 'Nothing to review'}
        </Lozenge>
        {counts.readyToLink > 0 ? <Lozenge appearance="success">{`${counts.readyToLink} ready to link`}</Lozenge> : null}
        {counts.mistyped > 0 ? <Lozenge appearance="moved">{`${counts.mistyped} mistyped`}</Lozenge> : null}
        {counts.aiAuthored > 0 ? <Lozenge appearance="discovery">{`${counts.aiAuthored} written by AI agents`}</Lozenge> : null}
      </Inline>
      {decided || countsCapped ? (
        <Text size="small">
          {[
            decided ? `Top suggestion was right in ${decided.topMatch} of ${decided.decided} decisions` : undefined,
            countsCapped ? `Counting the newest ${COUNT_RECORD_CAP} commits` : undefined,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      ) : null}
    </Stack>
  );
};
