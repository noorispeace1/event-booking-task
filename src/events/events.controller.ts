import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import { DbService } from '../db/db.service';
import { TicketsQueue } from '../tickets/tickets.queue';

type BookRequest = {
  name?: string;
  email?: string;
};

type EventRow = {
  id: number;
  title: string;
  starts_at: Date;
  capacity: number;
};

type BookingRow = {
  id: number;
  event_id: number;
  name: string;
  email: string;
  status: string;
  ticket_code: string | null;
  created_at: Date;
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EXCLUDED_STATUSES = ['rejected', 'cancelled', 'canceled', 'failed', 'declined'];

@Controller('events')
export class EventsController {
  constructor(
    private readonly db: DbService,
    private readonly tickets: TicketsQueue,
  ) {}

  @Get()
  async list() {
    const rows = await this.db.query<EventRow & { taken: number }>(
      `SELECT e.id,
              e.title,
              e.starts_at,
              e.capacity,
              COUNT(b.id) FILTER (
                WHERE LOWER(b.status) <> ALL($1::text[])
              )::int AS taken
       FROM events e
       LEFT JOIN bookings b ON b.event_id = e.id
       GROUP BY e.id
       ORDER BY e.id`,
      [EXCLUDED_STATUSES],
    );

    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      startsAt: row.starts_at,
      capacity: row.capacity,
      taken: row.taken,
      remaining: Math.max(0, row.capacity - row.taken),
    }));
  }

  @Get(':id')
  async findOne(@Param('id') eventIdParam: string) {
    const eventId = this.parseEventId(eventIdParam);

    const events = await this.db.query<EventRow>(
      'SELECT id, title, starts_at, capacity FROM events WHERE id = $1',
      [eventId],
    );
    if (events.length === 0) {
      throw new NotFoundException(`Event ${eventId} not found`);
    }

    const event = events[0];
    const bookings = await this.db.query<BookingRow>(
      `SELECT id, event_id, name, email, status, ticket_code, created_at
       FROM bookings
       WHERE event_id = $1
       ORDER BY id ASC`,
      [eventId],
    );

    const taken = bookings.filter(
      (b) => !EXCLUDED_STATUSES.includes(b.status.toLowerCase()),
    ).length;

    return {
      id: event.id,
      title: event.title,
      startsAt: event.starts_at,
      capacity: event.capacity,
      taken,
      remaining: Math.max(0, event.capacity - taken),
      bookings: bookings.map((b) => ({
        id: b.id,
        eventId: b.event_id,
        name: b.name,
        email: b.email,
        status: b.status,
        ticketCode: b.ticket_code,
        createdAt: b.created_at,
      })),
    };
  }

  @Post(':id/book')
  async book(@Param('id') eventIdParam: string, @Body() body: BookRequest) {
    const eventId = this.parseEventId(eventIdParam);

    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const email =
      typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';

    if (!name) {
      throw new BadRequestException('Name is required');
    }
    if (!email || !EMAIL_PATTERN.test(email)) {
      throw new BadRequestException('A valid email is required');
    }

    let booking: BookingRow;
    try {
      booking = await this.db.transaction(async (client) => {
        const checkResult = await client.query<{
          id: number;
          capacity: number;
          taken: number;
          already_booked: boolean;
        }>(
          `SELECT e.id,
                  e.capacity,
                  (
                    SELECT COUNT(*)::int
                    FROM bookings b
                    WHERE b.event_id = e.id
                      AND LOWER(b.status) <> ALL($3::text[])
                  ) AS taken,
                  EXISTS(
                    SELECT 1
                    FROM bookings b
                    WHERE b.event_id = e.id
                      AND LOWER(b.email) = $2
                  ) AS already_booked
           FROM events e
           WHERE e.id = $1
           FOR UPDATE`,
          [eventId, email, EXCLUDED_STATUSES],
        );

        if (checkResult.rows.length === 0) {
          throw new NotFoundException(`Event ${eventId} not found`);
        }

        const event = checkResult.rows[0];

        if (event.already_booked) {
          throw new ConflictException(
            'This email has already booked a seat for this event',
          );
        }

        if (event.taken >= event.capacity) {
          throw new ConflictException('This event is full');
        }

        const insertResult = await client.query<BookingRow>(
          `INSERT INTO bookings (event_id, name, email, status)
           VALUES ($1, $2, $3, 'pending')
           RETURNING id, event_id, name, email, status, ticket_code, created_at`,
          [eventId, name, email],
        );

        return insertResult.rows[0];
      });
    } catch (error: any) {
      if (error?.code === '23505') {
        throw new ConflictException(
          'This email has already booked a seat for this event',
        );
      }
      throw error;
    }

    await this.tickets.add('generate-ticket', {
      bookingId: booking.id,
      name: booking.name,
    });

    return {
      id: booking.id,
      eventId: booking.event_id,
      name: booking.name,
      email: booking.email,
      status: booking.status,
      ticketCode: booking.ticket_code,
      createdAt: booking.created_at,
    };
  }

  private parseEventId(raw: string): number {
    const id = Number(raw);
    if (!Number.isInteger(id) || id <= 0) {
      throw new BadRequestException('Invalid event id');
    }
    return id;
  }
}
