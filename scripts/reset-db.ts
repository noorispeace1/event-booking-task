/**
 * Wipes the database, rebuilds it from db/schema.sql, and clears the queue.
 *
 * Run it whenever you want a clean slate: `npm run db:reset`
 * Both test scripts do this for you before they start.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { Client } from 'pg';
import { Queue } from 'bullmq';
import { config } from '../src/config';
import { redisConnection, TICKETS_QUEUE } from '../src/tickets/queue.config';

async function waitForPostgres(timeoutMs = 60_000) {
  const startedAt = Date.now();
  let lastError: Error | undefined;

  while (Date.now() - startedAt < timeoutMs) {
    const client = new Client({ connectionString: config.databaseUrl });
    try {
      await client.connect();
      await client.end();
      return;
    } catch (error) {
      lastError = error as Error;
      await client.end().catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }

  throw new Error(
    `Could not reach Postgres at ${config.databaseUrl}\n` +
      `Last error: ${lastError?.message}\n\n` +
      `Is Docker running? Try: docker compose up -d`,
  );
}

export async function resetDatabase() {
  await waitForPostgres();

  const schema = readFileSync(join(__dirname, '..', 'db', 'schema.sql'), 'utf8');
  const client = new Client({ connectionString: config.databaseUrl });
  await client.connect();
  await client.query(schema);

  const events = await client.query(
    'SELECT id, title, capacity FROM events ORDER BY id',
  );
  await client.end();

  // Throw away any jobs left over from a previous run.
  const queue = new Queue(TICKETS_QUEUE, { connection: redisConnection() });
  await queue.obliterate({ force: true }).catch(() => undefined);
  await queue.close();

  console.log('Database reset. Events:');
  for (const event of events.rows) {
    console.log(`  #${event.id}  ${event.title}  (${event.capacity} seats)`);
  }
}

if (require.main === module) {
  resetDatabase().catch((error) => {
    console.error(`\n${error.message}\n`);
    process.exit(1);
  });
}
