/**
 * npm run test:speed
 *
 * Sends the same 20 booking requests while checking GET /health over and
 * over. Passes if everything stays fast.
 *
 * /health does nothing at all. If it gets slow, something else in your app
 * is holding the whole thing up.
 */
import { resetDatabase } from '../scripts/reset-db';
import {
  API,
  line,
  percentile,
  sleep,
  timedFetch,
  verdict,
  waitForApi,
} from './helpers';

const EVENT_ID = 1;
const PEOPLE = 20;

const BOOKING_P95_LIMIT = 300; // ms
const HEALTH_P95_LIMIT = 150; // ms
const HEALTH_MAX_LIMIT = 500; // ms

const WATCH_AFTER_BOOKING_MS = 6_000;

async function main() {
  console.log('');
  console.log('  Speed test: is the app still answering while it works?');
  line();

  await resetDatabase();
  await waitForApi();

  // A few warm-up calls so we are not measuring startup.
  for (let i = 0; i < 10; i++) {
    await timedFetch(`${API}/health`);
  }

  const healthTimes: number[] = [];
  let watching = true;

  const healthWatcher = (async () => {
    while (watching) {
      const result = await timedFetch(`${API}/health`, {}, 30_000);
      healthTimes.push(result.ms);
      await sleep(100);
    }
  })();

  const people = Array.from({ length: PEOPLE }, (_, i) => ({
    name: `Candidate ${i + 1}`,
    email: `person${i + 1}@example.com`,
  }));

  console.log(`  Sending ${PEOPLE} booking requests...`);
  const startedAt = Date.now();

  const bookings = await Promise.all(
    people.map((person) =>
      timedFetch(`${API}/events/${EVENT_ID}/book`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(person),
      }),
    ),
  );

  const bookingWallClock = Date.now() - startedAt;
  console.log(`  All ${PEOPLE} answered after ${bookingWallClock} ms`);
  console.log(`  Watching /health for another ${WATCH_AFTER_BOOKING_MS / 1000}s while tickets are made...`);

  await sleep(WATCH_AFTER_BOOKING_MS);
  watching = false;
  await healthWatcher;

  const bookingTimes = bookings.map((b) => b.ms);
  const broken = bookings.filter((b) => b.status === 0 || b.status >= 500);

  const bookingP95 = percentile(bookingTimes, 95);
  const healthP95 = percentile(healthTimes, 95);
  const healthMax = Math.round(Math.max(...healthTimes));

  line();
  console.log('  Booking requests');
  console.log(`    slowest        ${Math.round(Math.max(...bookingTimes))} ms`);
  console.log(`    95th percent   ${bookingP95} ms   (limit ${BOOKING_P95_LIMIT} ms)`);
  console.log('');
  console.log(`  GET /health   (${healthTimes.length} calls)`);
  console.log(`    slowest        ${healthMax} ms   (limit ${HEALTH_MAX_LIMIT} ms)`);
  console.log(`    95th percent   ${healthP95} ms   (limit ${HEALTH_P95_LIMIT} ms)`);
  console.log('');

  if (broken.length > 0) {
    console.log(`  Example error: ${JSON.stringify(broken[0].body).slice(0, 200)}`);
    console.log('');
  }

  const checks: [string, boolean, string][] = [
    [
      'No request crashed',
      broken.length === 0,
      `${broken.length} request(s) came back as a server error or not at all`,
    ],
    [
      'Bookings answer quickly',
      bookingP95 <= BOOKING_P95_LIMIT,
      `95th percentile was ${bookingP95} ms, limit is ${BOOKING_P95_LIMIT} ms`,
    ],
    [
      'Health stays quick throughout',
      healthP95 <= HEALTH_P95_LIMIT,
      `95th percentile was ${healthP95} ms, limit is ${HEALTH_P95_LIMIT} ms`,
    ],
    [
      'Health never stalls',
      healthMax <= HEALTH_MAX_LIMIT,
      `slowest was ${healthMax} ms, limit is ${HEALTH_MAX_LIMIT} ms`,
    ],
  ];

  let passed = true;
  for (const [label, ok, detail] of checks) {
    console.log(`  ${ok ? '[ok]  ' : '[FAIL]'} ${label}`);
    if (!ok) {
      console.log(`         ${detail}`);
      passed = false;
    }
  }
  console.log('');

  verdict(passed);
}

main().catch((error) => {
  console.error(`\n  ${error.message}\n`);
  process.exit(1);
});
