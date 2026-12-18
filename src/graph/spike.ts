/**
 * SPIKE ONLY (graph-repair branch). Not production code.
 *
 * Purpose: answer the Phase 1 questions for the Teamwork Graph connector.
 *  - Does the `graph:connector` module deploy and install without early access?
 *  - After an admin clicks Connect, can we push one Commit object linked to SHOP-12?
 *  - Does Rovo show it?
 *
 * How it works: Forge calls `onConnectionChange` when an admin creates, updates
 * or deletes the connection in admin.atlassian.com. On CREATED we remember the
 * connection id in Forge KVS and push a single test commit to the graph.
 * Every call is wrapped in try/catch and only logs, so nothing here can break
 * the rest of the app.
 */
import { graph } from '@forge/teamwork-graph';
import { kvs } from '@forge/kvs';

/** KVS key that holds the current Teamwork Graph connection id. */
const CONNECTION_KEY = 'graph:connection';

/** The shape Forge passes to onConnectionChange (see the module reference). */
interface ConnectionChangeEvent {
  action?: 'CREATED' | 'UPDATED' | 'DELETED';
  name?: string;
  connectionId?: string;
  configProperties?: Record<string, unknown>;
}

const REPO_URL = 'https://bitbucket.org/tracebind-demo/shop-api';

/**
 * One real demo commit with no Jira key in its message, which belongs to SHOP-12
 * (the admin audit log story). This is the "graph repair" case: Bitbucket can't
 * link it to SHOP-12 on its own because the message has no key.
 */
const SPIKE_COMMIT = {
  hash: '567c41ed5ea1f1e36b2e56aef4659ea4434485ea',
  message: 'record price and refund changes in the admin audit log',
  issueKey: 'SHOP-12',
};

/**
 * The graph requires the repository named in a commit's containerKey to be sent
 * in the same setObjects call, so we always send this alongside the commit.
 */
export function spikeRepositoryObject(now: string) {
  return {
    schemaVersion: '2.0',
    id: 'tracebind-demo/shop-api',
    updateSequenceNumber: Date.parse(now),
    displayName: 'shop-api',
    description: 'Tracebind demo repository',
    url: REPO_URL,
    createdAt: now,
    lastUpdatedAt: now,
    permissions: { accessControls: [{ principals: [{ type: 'EVERYONE' as const }] }] },
    'atlassian:repository': { name: 'shop-api' },
  };
}

/** Builds the Commit object exactly as the @forge/teamwork-graph types describe it. */
export function spikeCommitObject(now: string) {
  return {
    schemaVersion: '2.0',
    id: SPIKE_COMMIT.hash,
    updateSequenceNumber: Date.parse(now),
    displayName: SPIKE_COMMIT.message,
    description: `Linked to ${SPIKE_COMMIT.issueKey} by Tracebind`,
    url: `${REPO_URL}/commits/${SPIKE_COMMIT.hash}`,
    createdAt: now,
    lastUpdatedAt: now,
    // Visible to everyone on the site, so Rovo can show it to any user in the spike.
    permissions: { accessControls: [{ principals: [{ type: 'EVERYONE' as const }] }] },
    containerKey: {
      type: 'atlassian:repository' as const,
      value: { repositoryId: 'tracebind-demo/shop-api' },
    },
    associations: {
      lastUpdatedAt: now,
      updateSequenceNumber: Date.parse(now),
      set: [{ associationType: 'issueIdOrKeys', values: [SPIKE_COMMIT.issueKey] }],
    },
    'atlassian:commit': {
      hash: SPIKE_COMMIT.hash,
      displayId: SPIKE_COMMIT.hash.slice(0, 7),
      message: SPIKE_COMMIT.message,
      flags: [],
      fileCount: 0,
      files: [],
      authorTimestamp: now,
    },
  };
}

/** Handler for the graph:connector datasource.onConnectionChange function. */
export async function onConnectionChange(event: ConnectionChangeEvent): Promise<{ success: boolean }> {
  console.log('[graph-spike] onConnectionChange', JSON.stringify({ action: event?.action, connectionId: event?.connectionId }));
  try {
    if (event?.action === 'DELETED') {
      // Atlassian deletes the connection's data itself; we only forget the id.
      await kvs.delete(CONNECTION_KEY);
      return { success: true };
    }
    if (!event?.connectionId) return { success: true };
    await kvs.set(CONNECTION_KEY, { connectionId: event.connectionId, at: new Date().toISOString() });

    if (event.action === 'CREATED') await pushSpikeCommit(event.connectionId);
  } catch (err) {
    // Never throw from here: a graph problem must not affect anything else.
    console.error('[graph-spike] failed', err instanceof Error ? err.message : String(err));
  }
  return { success: true };
}

/** Sends the repository and the test commit, then reads back what the graph stored. */
async function pushSpikeCommit(connectionId: string): Promise<Record<string, unknown>> {
  const now = new Date().toISOString();
  const set = await graph.setObjects({
    connectionId,
    objects: [spikeRepositoryObject(now), spikeCommitObject(now)],
  });
  console.log('[graph-spike] setObjects result', JSON.stringify(set));
  return { set, ...(await readSpikeCommit(connectionId)) };
}

/** Read-only: what the graph holds for the test commit and whether search has indexed it. */
async function readSpikeCommit(connectionId: string): Promise<Record<string, unknown>> {
  // The commit's external id is its repository plus hash, as the rejection message showed.
  const lookup = { connectionId, objectType: 'atlassian:commit', externalId: SPIKE_COMMIT.hash };
  const stored = await graph.getObjectByExternalId(lookup).catch((e: unknown) => ({ error: String(e) }));
  const index = await graph.getObjectIndexStatusByExternalId(lookup).catch((e: unknown) => ({ error: String(e) }));
  console.log('[graph-spike] readback', JSON.stringify({ stored, index }));
  return { stored, index };
}

/**
 * TEMPORARY web trigger for the spike: re-pushes the test commit using the saved
 * connection, so we don't need the admin to disconnect and reconnect after a fix.
 * It only ever sends the one fixed demo commit. Remove before Phase 2.
 */
export async function graphSpikePush(request?: { method?: string }): Promise<{ statusCode: number; headers: Record<string, string[]>; body: string }> {
  const headers = { 'Content-Type': ['application/json'] };
  try {
    const saved = (await kvs.get(CONNECTION_KEY)) as { connectionId?: string } | undefined;
    if (!saved?.connectionId) return { statusCode: 409, headers, body: JSON.stringify({ error: 'not connected' }) };
    // GET only reads; POST pushes again.
    const result = request?.method === 'GET'
      ? await readSpikeCommit(saved.connectionId)
      : await pushSpikeCommit(saved.connectionId);
    return { statusCode: 200, headers, body: JSON.stringify(result) };
  } catch (err) {
    return { statusCode: 500, headers, body: JSON.stringify({ error: err instanceof Error ? err.message : String(err) }) };
  }
}
