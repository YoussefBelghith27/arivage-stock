// Copies the old SQLite database (server/data/stock.db, or SQLITE_PATH) into Postgres (DATABASE_URL, or the local PGlite).
// Usage: npm run migrate-sqlite        Run once, before the first start on Postgres. Sessions are not copied: everyone signs in again.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openDb, tx } from '../db.js';
import { openSqlite } from './sqlite-legacy.js';

// Parents before children (foreign keys).
const TABLES = ['users', 'settings', 'articles', 'sales', 'reseller_prices', 'external_items', 'external_purchases', 'reseller_sales'];
const WITH_ID = ['users', 'articles', 'sales', 'external_items', 'external_purchases', 'reseller_sales'];

export function migrate(sqlite, db) {
  return tx(db, async (db) => {
    // Only a new database: its seed articles are replaced, real data never.
    if ((await db.prepare('SELECT (SELECT COUNT(*) FROM users) + (SELECT COUNT(*) FROM sales) AS n').get()).n) {
      throw new Error('La base Postgres contient déjà des comptes ou des ventes : migration annulée.');
    }
    await db.exec(`TRUNCATE ${TABLES.join(', ')} RESTART IDENTITY CASCADE`);
    const counts = {};
    for (const table of TABLES) {
      const rows = sqlite.prepare(`SELECT * FROM ${table}`).all();
      for (const row of rows) {
        const cols = Object.keys(row);
        await db.prepare(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).run(...Object.values(row));
      }
      const n = (await db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()).n;
      if (n !== rows.length) throw new Error(`${table} : ${rows.length} lignes lues, ${n} copiées`);
      counts[table] = n;
    }
    // Ids were copied as is: new rows continue after the highest one.
    for (const table of WITH_ID) {
      await db.exec(`SELECT setval(pg_get_serial_sequence('${table}', 'id'), COALESCE((SELECT MAX(id) FROM ${table}), 0) + 1, false)`);
    }
    return counts;
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = process.env.SQLITE_PATH || fileURLToPath(new URL('../data/stock.db', import.meta.url));
  if (!existsSync(file)) {
    console.error(`Base SQLite introuvable : ${file}`);
    process.exit(1);
  }
  const sqlite = openSqlite(file);
  const db = await openDb();
  try {
    console.table(await migrate(sqlite, db));
    console.log(`Migration terminée vers ${process.env.DATABASE_URL ? 'Postgres (DATABASE_URL)' : `PGlite local (${process.env.DB_PATH || 'server/data/pg'})`}.`);
  } finally {
    sqlite.close();
    await db.close();
  }
}
