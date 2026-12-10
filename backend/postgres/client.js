"use strict";

// Isolated PostgreSQL adapter. Existing SQL Server routes stay unchanged
// until all data services and queries have been migrated.
const { currentActor } = require("../lib/requestActor");
let pool;

function getPgPool() {
  if (!pool) {
    if (!process.env.DATABASE_URL) {
      throw new Error("DATABASE_URL is required for PostgreSQL connections.");
    }
    // The pg package must be installed and locked before activating this path.
    const { Pool } = require("pg");
    // Preserve pg's existing certificate-verifying behavior explicitly.
    const url = new URL(process.env.DATABASE_URL);
    if (["prefer", "require", "verify-ca"].includes(url.searchParams.get("sslmode")) &&
        url.searchParams.get("uselibpqcompat") !== "true") url.searchParams.set("sslmode", "verify-full");
    pool = new Pool({
      connectionString: url.toString(),
      max: Math.max(1, Math.min(10, Number(process.env.PG_POOL_MAX) || 3)),
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 5000
    });
    pool.on("error", err => console.error("PostgreSQL pool error:", err.code || "unknown"));
  }
  return pool;
}

async function withPgTransaction(callback, connectionPool = getPgPool()) {
  const client = await connectionPool.connect();
  try {
    await client.query("BEGIN");
    const actor = currentActor();
    // SET LOCAL is scoped to this transaction, so pooled connections cannot
    // carry administrator identity into subsequent requests.
    if (actor.userId != null) {
      await client.query(
        "SELECT set_config('timetable.actor_user_id', $1::text, true), set_config('timetable.actor_username', $2::text, true)",
        [String(actor.userId), actor.username || ""]
      );
    }
    const result = await callback(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try { await client.query("ROLLBACK"); }
    catch (rollbackError) { console.error("PostgreSQL rollback failed:", rollbackError.code || "unknown"); }
    throw error;
  } finally {
    client.release();
  }
}

async function withPgAdvisoryLock(name, callback, connectionPool = getPgPool()) {
  return withPgTransaction(async client => {
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))", [name]);
    return callback(client);
  }, connectionPool);
}

async function closePgPool() {
  if (pool) {
    const old = pool;
    pool = undefined;
    await old.end();
  }
}

module.exports = { getPgPool, withPgTransaction, withPgAdvisoryLock, closePgPool };
