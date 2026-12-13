import { config as loadEnv } from 'dotenv';

loadEnv();

export const config = {
  port: Number(process.env.PORT ?? 3030),
  databaseUrl:
    process.env.DATABASE_URL ?? 'postgres://app:app@localhost:5440/events',
  redisUrl: process.env.REDIS_URL ?? 'redis://localhost:6390',
};
