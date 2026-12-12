import { existsSync } from 'node:fs';

export function loadSeedEnv(file = '.env.seed'): void {
  if (!existsSync(file)) {
    throw new Error(`${file} not found. Run: cp .env.seed.example .env.seed and fill in the values.`);
  }
  process.loadEnvFile(file);
}

export function requireEnv(name: string, hint: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is missing in .env.seed. ${hint}`);
  return value;
}

export function fail(error: unknown): never {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
