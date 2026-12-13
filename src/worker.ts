import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Worker } from 'bullmq';
import { AppModule } from './app.module';
import { DbService } from './db/db.service';
import { generateTicket } from './tickets/ticket.generator';
import { redisConnection, TICKETS_QUEUE } from './tickets/queue.config';

/**
 * The worker. This runs as its own process, separate from the API.
 *
 * `npm run dev` starts both: the API on one process, this on another. You
 * will see its output in magenta.
 *
 * Anything added to the queue shows up here. Below is a working example job
 * so you can see the shape of it. Add your own handler next to it.
 */
async function bootstrap() {
  // Gives the worker the same DbService the API uses.
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  const db = app.get(DbService);

  const worker = new Worker(
    TICKETS_QUEUE,
    async (job) => {
      console.log(`[worker] picked up job "${job.name}"`, job.data);

      // ---- Example, so you can see how this works -------------------------
      // Added from anywhere with: await this.tickets.add('example', { hello: 'world' })
      if (job.name === 'example') {
        const rows = await db.query('SELECT COUNT(*)::int AS count FROM events');
        console.log(`[worker] example job ran. events in db: ${rows[0].count}`);
        return;
      }
      // ---------------------------------------------------------------------

      if (job.name === 'generate-ticket') {
        const { bookingId, name } = job.data as {
          bookingId: number;
          name: string;
        };

        const ticketCode = generateTicket(bookingId, name);

        await db.query(
          `UPDATE bookings
           SET ticket_code = $1, status = 'confirmed'
           WHERE id = $2`,
          [ticketCode, bookingId],
        );

        console.log(
          `[worker] ticket ready for booking #${bookingId}: ${ticketCode}`,
        );
        return { bookingId, ticketCode };
      }

      throw new Error(`[worker] no handler for job "${job.name}"`);
    },
    {
      connection: redisConnection(),
      concurrency: 1,
    },
  );

  worker.on('completed', (job) => {
    console.log(`[worker] finished job ${job.id} ("${job.name}")`);
  });

  worker.on('failed', (job, error) => {
    console.error(`[worker] job ${job?.id} failed: ${error.message}`);
  });

  console.log(`[worker] waiting for jobs on the "${TICKETS_QUEUE}" queue`);

  const shutdown = async () => {
    console.log('[worker] shutting down');
    await worker.close();
    await app.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap();
