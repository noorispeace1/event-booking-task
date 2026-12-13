import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Pool, PoolClient } from 'pg';
import { config } from '../config';

/**
 * Thin wrapper around a Postgres connection pool.
 *
 * This is already set up for you. Two methods:
 *
 *   db.query(...)       runs one statement
 *   db.transaction(...) runs several statements as one unit
 *
 * Examples:
 *
 *   const rows = await db.query('SELECT * FROM events WHERE id = $1', [1]);
 *
 *   const result = await db.transaction(async (client) => {
 *     const a = await client.query('SELECT ...');
 *     await client.query('INSERT ...');
 *     return something;
 *   });
 *
 * Everything inside transaction() either all happens or none of it happens.
 * If the function you pass in throws, the whole thing is rolled back.
 */
@Injectable()
export class DbService implements OnModuleDestroy {
  // The pool holds at most 10 connections at a time. Worth remembering.
  private readonly pool = new Pool({
    connectionString: config.databaseUrl,
    max: 10,
  });

  async query<T = any>(sql: string, params: any[] = []): Promise<T[]> {
    const result = await this.pool.query(sql, params);
    return result.rows as T[];
  }

  async transaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async onModuleDestroy() {
    await this.pool.end();
  }
}
