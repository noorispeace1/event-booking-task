import {
  BadRequestException,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
} from '@nestjs/common';
import { DbService } from '../db/db.service';

type BookingWithEventRow = {
  id: number;
  event_id: number;
  event_title: string;
  name: string;
  email: string;
  status: string;
  ticket_code: string | null;
  created_at: Date;
};

@Controller('bookings')
export class BookingsController {
  constructor(private readonly db: DbService) {}

  @Get(':id')
  async findOne(@Param('id') bookingIdParam: string) {
    const bookingId = Number(bookingIdParam);
    if (!Number.isInteger(bookingId) || bookingId <= 0) {
      throw new BadRequestException('Invalid booking id');
    }

    const rows = await this.db.query<BookingWithEventRow>(
      `SELECT b.id,
              b.event_id,
              e.title AS event_title,
              b.name,
              b.email,
              b.status,
              b.ticket_code,
              b.created_at
       FROM bookings b
       JOIN events e ON e.id = b.event_id
       WHERE b.id = $1`,
      [bookingId],
    );

    if (rows.length === 0) {
      throw new NotFoundException(`Booking ${bookingId} not found`);
    }

    const booking = rows[0];
    return {
      id: booking.id,
      eventId: booking.event_id,
      eventTitle: booking.event_title,
      name: booking.name,
      email: booking.email,
      status: booking.status,
      ticketCode: booking.ticket_code,
      createdAt: booking.created_at,
    };
  }

  @Delete(':id')
  async remove(@Param('id') bookingIdParam: string) {
    const bookingId = Number(bookingIdParam);
    if (!Number.isInteger(bookingId) || bookingId <= 0) {
      throw new BadRequestException('Invalid booking id');
    }

    const deleted = await this.db.query<{
      id: number;
      event_id: number;
      name: string;
      email: string;
    }>(
      `DELETE FROM bookings
       WHERE id = $1
       RETURNING id, event_id, name, email`,
      [bookingId],
    );

    if (deleted.length === 0) {
      throw new NotFoundException(`Booking ${bookingId} not found`);
    }

    return {
      removed: true,
      id: deleted[0].id,
      eventId: deleted[0].event_id,
    };
  }
}
