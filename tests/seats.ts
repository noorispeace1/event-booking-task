/**
 * npm run test:seats
 *
 * Sends 20 booking requests at the same moment to an event with 5 seats.
 * Passes if exactly 5 people got in.
 *
 * You do not need to change this file, but do read it. It is worth knowing
 * what is being done to your code.
 */
import { resetDatabase } from '../scripts/reset-db';
import { API, line, seatReport, timedFetch, verdict, waitForApi } from './helpers';

const EVENT_ID = 1;
const PEOPLE = 20;

async function main() {
  console.log('');
  console.log('  Seat test: 20 people, 5 seats, all at once');
  line();

  await resetDatabase();
  await waitForApi();

  const people = Array.from({ length: PEOPLE }, (_, i) => ({
    name: `Candidate ${i + 1}`,
    email: `person${i + 1}@example.com`,
  }));

  // All of them fired off together, with nothing awaited in between.
  const results = await Promise.all(
    people.map((person) =>
      timedFetch(`${API}/events/${EVENT_ID}/book`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(person),
      }),
    ),
  );

  const booked = results.filter((r) => r.status >= 200 && r.status < 300);
  const rejected = results.filter((r) => r.status >= 400 && r.status < 500);
  const broken = results.filter((r) => r.status === 0 || r.status >= 500);

  const counts = new Map<number, number>();
  for (const result of results) {
    counts.set(result.status, (counts.get(result.status) ?? 0) + 1);
  }

  console.log('  Responses:');
  for (const [status, count] of [...counts.entries()].sort((a, b) => a[0] - b[0])) {
    const label = status === 0 ? 'no response' : String(status);
    console.log(`    ${String(label).padEnd(12)} ${count}`);
  }

  if (broken.length > 0) {
    console.log('');
    console.log(`  Example error: ${JSON.stringify(broken[0].body).slice(0, 200)}`);
  }

  const report = await seatReport(EVENT_ID);
  console.log('');
  console.log('  Booking rows in the database:');
  if (report.byStatus.length === 0) {
    console.log('    (none)');
  }
  for (const row of report.byStatus) {
    console.log(`    ${String(row.status).padEnd(12)} ${row.count}`);
  }

  line();
  console.log(`  Seats on the event       ${report.capacity}`);
  console.log(`  Got a success response   ${booked.length}`);
  console.log(`  Got a rejection          ${rejected.length}`);
  console.log(`  Seats taken in the db    ${report.taken}`);
  console.log('');

  const checks: [string, boolean, string][] = [
    [
      'No request crashed',
      broken.length === 0,
      `${broken.length} request(s) came back as a server error or not at all`,
    ],
    [
      'Exactly 5 success responses',
      booked.length === report.capacity,
      `got ${booked.length}, expected ${report.capacity}`,
    ],
    [
      'Exactly 5 seats taken in the database',
      report.taken === report.capacity,
      `got ${report.taken}, expected ${report.capacity}`,
    ],
    [
      'Everyone else was rejected',
      rejected.length === PEOPLE - report.capacity,
      `got ${rejected.length}, expected ${PEOPLE - report.capacity}`,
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
