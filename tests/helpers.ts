import { Client } from 'pg';
import { config } from '../src/config';

export const API = `http://localhost:${config.port}`;

export const sleep = (ms: number) =>
  new Promise((resolve) => setTimeout(resolve, ms));

export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(
    sorted.length - 1,
    Math.ceil((p / 100) * sorted.length) - 1,
  );
  return Math.round(sorted[Math.max(0, index)]);
}

export async function waitForApi(timeoutMs = 30_000) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const response = await fetch(`${API}/health`, {
        signal: AbortSignal.timeout(2000),
      });
      if (response.ok) return;
    } catch {
      // not up yet
    }
    await sleep(500);
  }
  throw new Error(
    `The API did not answer at ${API}/health\n\n` +
      `Start it in another terminal first:  npm run dev`,
  );
}

/** How long one request took, and what came back. */
export async function timedFetch(
  url: string,
  init: RequestInit = {},
  timeoutMs = 30_000,
): Promise<{ ms: number; status: number; body: any }> {
  const startedAt = Date.now();
  try {
    const response = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await response.text();
    let body: any = text;
    try {
      body = JSON.parse(text);
    } catch {
      // leave it as text
    }
    return { ms: Date.now() - startedAt, status: response.status, body };
  } catch (error) {
    return {
      ms: Date.now() - startedAt,
      status: 0,
      body: (error as Error).message,
    };
  }
}

export async function withDb<T>(fn: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: config.databaseUrl });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

/**
 * Seats considered taken for an event.
 *
 * Any booking row counts, unless it has been explicitly marked as not
 * happening. So if you add your own status values, a rejected attempt should
 * say so in its status.
 */
const NOT_TAKEN = ['rejected', 'cancelled', 'canceled', 'failed', 'declined'];

export async function seatReport(eventId: number) {
  return withDb(async (client) => {
    const event = await client.query(
      'SELECT capacity FROM events WHERE id = $1',
      [eventId],
    );
    const byStatus = await client.query(
      'SELECT status, COUNT(*)::int AS count FROM bookings WHERE event_id = $1 GROUP BY status ORDER BY status',
      [eventId],
    );

    const rows: { status: string; count: number }[] = byStatus.rows;
    const taken = rows
      .filter((row) => !NOT_TAKEN.includes(String(row.status).toLowerCase()))
      .reduce((sum, row) => sum + row.count, 0);

    return {
      capacity: event.rows[0]?.capacity as number,
      byStatus: rows,
      taken,
    };
  });
}

export const line = (char = '-') => console.log(char.repeat(62));

export function verdict(passed: boolean) {
  line('=');
  if (passed) {
    console.log('  PASS');
    line('=');
    process.exit(0);
  }
  console.log('  FAIL');
  line('=');
  process.exit(1);
}
