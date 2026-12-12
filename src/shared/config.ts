import { TracebindError } from './errors';

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new TracebindError(
      'missing_config',
      `${name} is not set. Run forge variables set --encrypt ${name}, then forge deploy.`,
    );
  }
  return value;
}

export function bitbucketToken(): string {
  return requireEnv('BITBUCKET_TOKEN');
}

export function webhookSecret(): string {
  return requireEnv('BITBUCKET_WEBHOOK_SECRET');
}
