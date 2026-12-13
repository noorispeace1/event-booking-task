import { Module } from '@nestjs/common';
import { BookingsController } from './bookings/bookings.controller';
import { DbModule } from './db/db.module';
import { EventsController } from './events/events.controller';
import { HealthController } from './health/health.controller';
import { TicketsModule } from './tickets/tickets.module';

@Module({
  imports: [DbModule, TicketsModule],
  controllers: [HealthController, EventsController, BookingsController],
})
export class AppModule {}
