import { Controller, Get } from '@nestjs/common';

/**
 * Do not change this file.
 *
 * This endpoint does nothing at all. It touches no database and no network.
 * It exists so we can check whether the rest of your app is still able to
 * answer requests while tickets are being generated.
 *
 * `npm run test:speed` calls this repeatedly. It should always be fast.
 */
@Controller('health')
export class HealthController {
  @Get()
  check() {
    return { ok: true, at: Date.now() };
  }
}
