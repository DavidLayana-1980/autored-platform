import { sql } from 'drizzle-orm';
import { drizzle, NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

const globalForDb = globalThis as unknown as {
  autoredPool?: Pool;
};

export const pool =
  globalForDb.autoredPool ??
  new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 10,
  });

if (process.env.NODE_ENV !== 'production') {
  globalForDb.autoredPool = pool;
}

export const db: NodePgDatabase<typeof schema> = drizzle(pool, { schema });

/**
 * Ejecuta consultas dentro de una transacción con contexto RLS de organización.
 * Garantiza aislamiento multi-tenant a nivel de PostgreSQL (Capa 2 y Capa 3).
 */
export async function withOrgContext<T>(
  organizationId: string,
  fn: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<T>
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('app.current_org_id', ${organizationId}, true)`);
    return fn(tx);
  });
}