import React, { useState } from 'react';
import { Button, Form, FormFooter, Heading, Label, Stack, Text, Textfield } from '@forge/react';
import { ErrorBanner } from './Feedback';
import { useAction } from './hooks';

interface Props {
  spaceKey?: string;
  isAdmin: boolean;
  onChanged: () => Promise<void> | void;
}

export const ReportSection = ({ spaceKey, isAdmin, onChanged }: Props) => {
  const [value, setValue] = useState(spaceKey ?? '');
  const [saved, setSaved] = useState(false);
  const save = useAction('saveReportSettings', async () => {
    setSaved(true);
    await onChanged();
  });

  return (
    <Stack space="space.100">
      <Heading size="medium">Weekly report</Heading>
      <Text>Tracebind can publish a weekly report of untracked commits to a Confluence space.</Text>
      {isAdmin ? (
        <Form onSubmit={async () => { setSaved(false); await save.run({ spaceKey: value.trim() }); }}>
          <Label labelFor="space-key">Confluence space key</Label>
          <Textfield id="space-key" name="spaceKey" value={value} placeholder="ENG" onChange={(e) => setValue(String(e.target.value ?? ''))} />
          <FormFooter align="start">
            <Button type="submit" appearance="primary" isDisabled={save.busy || value.trim() === ''}>
              {save.busy ? 'Saving…' : 'Save'}
            </Button>
          </FormFooter>
          {saved ? <Text>Saved.</Text> : null}
        </Form>
      ) : (
        <Text>{spaceKey ? `Space key: ${spaceKey}` : 'No space configured.'}</Text>
      )}
      {save.error ? <ErrorBanner message={save.error} title="Could not save the report settings" /> : null}
    </Stack>
  );
};
