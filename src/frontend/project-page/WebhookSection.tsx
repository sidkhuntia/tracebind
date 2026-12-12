import React, { useState } from 'react';
import { Button, CodeBlock, Heading, List, ListItem, Stack, Text } from '@forge/react';
import { ErrorBanner } from './Feedback';
import { useAction } from './hooks';

export const WebhookSection = () => {
  const [url, setUrl] = useState<string | undefined>();
  const action = useAction<{ url: string }>('getWebhookUrl', ({ url: value }) => setUrl(value));

  return (
    <Stack space="space.100">
      <Heading size="medium">Bitbucket webhook</Heading>
      <Text>Pushes reach Tracebind through a webhook. A daily scan catches anything the webhook misses.</Text>
      {url ? (
        <>
          <CodeBlock text={url} language="text" shouldWrapLongLines />
          <List type="ordered">
            <ListItem>In Bitbucket, open Repository settings, then Webhooks, then Add webhook.</ListItem>
            <ListItem>Paste the URL above and set Secret to the value of BITBUCKET_WEBHOOK_SECRET.</ListItem>
            <ListItem>Under Triggers, choose Repository push, then save.</ListItem>
          </List>
        </>
      ) : (
        <Button isDisabled={action.busy} onClick={() => void action.run()}>
          {action.busy ? 'Loading…' : 'Show webhook URL'}
        </Button>
      )}
      {action.error ? <ErrorBanner message={action.error} title="Could not get the webhook URL" /> : null}
    </Stack>
  );
};
