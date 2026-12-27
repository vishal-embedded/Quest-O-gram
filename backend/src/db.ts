import pg from "pg";
import { config } from "./config.js";

// Ensure DATE columns return clean 'YYYY-MM-DD' strings instead of timezone-shifted JS Dates
pg.types.setTypeParser(1082, (val: string) => val);
// Ensure NUMERIC columns return JS numbers
pg.types.setTypeParser(1700, (val: string) => Number(val));

export const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  ssl: config.databaseSsl ? { rejectUnauthorized: false } : undefined,
  max: 20,
  idleTimeoutMillis: 30_000,
});

export type DbClient = pg.PoolClient;

/**
 * Runs a database callback inside a transaction.
 * When `userId` is provided, sets PostgreSQL session variable `app.current_user_id`
 * so Row Level Security (RLS) policies apply consistently to every query.
 */
export async function withTransaction<T>(
  fn: (client: DbClient) => Promise<T>,
  userId?: string | null
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    if (userId) {
      await client.query("SELECT set_config('app.current_user_id', $1, true)", [userId]);
    } else {
      await client.query("SELECT set_config('app.current_user_id', '', true)");
    }
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function withUserQuery<T>(
  userId: string,
  fn: (client: DbClient) => Promise<T>
): Promise<T> {
  return withTransaction(fn, userId);
}
