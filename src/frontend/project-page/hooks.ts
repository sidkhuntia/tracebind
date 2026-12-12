import { useCallback, useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';
import type { Result } from '../../shared/types';

export const UNREACHABLE = 'Tracebind could not reach its backend. Reload the page and try again.';

// Resolvers return Result<T>, but invoke itself can still reject (for example when a resolver is not defined yet).
export async function call<T>(name: string, payload?: Record<string, unknown>): Promise<Result<T>> {
  try {
    return (await invoke<Result<T>>(name, payload)) as Result<T>;
  } catch {
    return { ok: false, error: UNREACHABLE };
  }
}

interface ResolverState<T> {
  data?: T;
  error?: string;
  loading: boolean;
}

// Loads a resolver on mount. reload() keeps the previous data on screen while it refetches.
export function useResolver<T>(name: string, payload?: Record<string, unknown>) {
  const [state, setState] = useState<ResolverState<T>>({ loading: true });
  const payloadKey = JSON.stringify(payload ?? null);

  const reload = useCallback(async () => {
    setState((previous) => ({ ...previous, loading: true }));
    const result = await call<T>(name, payload);
    setState((previous) => (result.ok ? { data: result.data, loading: false } : { data: previous.data, error: result.error, loading: false }));
  }, [name, payloadKey]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { ...state, reload };
}

// Runs a mutating resolver on demand and tracks its busy and error state.
export function useAction<T = Record<string, never>>(name: string, onSuccess?: (data: T) => Promise<void> | void) {
  const [state, setState] = useState<{ busy: boolean; error?: string }>({ busy: false });

  const run = async (payload?: Record<string, unknown>): Promise<T | undefined> => {
    setState({ busy: true });
    const result = await call<T>(name, payload);
    if (!result.ok) {
      setState({ busy: false, error: result.error });
      return undefined;
    }
    await onSuccess?.(result.data);
    setState({ busy: false });
    return result.data;
  };

  return { ...state, run };
}
