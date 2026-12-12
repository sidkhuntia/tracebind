import React from 'react';
import { SectionMessage, Text } from '@forge/react';

export const ErrorBanner = ({ message, title = 'Something went wrong' }: { message: string; title?: string }) => (
  <SectionMessage appearance="error" title={title}>
    <Text>{message}</Text>
  </SectionMessage>
);
