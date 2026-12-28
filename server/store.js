'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

const { DEMO_ADDRESSES } = require('./demo-data');

function cloneDemos() {
  return DEMO_ADDRESSES.map((item) => ({ ...item }));
}

/** Сначала настоящие адреса (новые выше), затем примеры. */
function sortAddresses(list) {
  return list.slice().sort((a, b) => {
    if (a.isDemo !== b.isDemo) return a.isDemo ? 1 : -1;
    return String(b.createdAt).localeCompare(String(a.createdAt));
  });
}

function toRecord(row) {
  return {
    id: row.id,
    city: row.city,
    address: row.address,
    who: row.who,
    category: row.category,
    description: row.description,
    contact: row.contact || '',
    isDemo: Boolean(row.isDemo),
    createdAt: row.createdAt,
  };
}

/** Хранилище в JSON-файле: общее для посетителей, пока живёт сервер. */
class FileStore {
  constructor({ filePath, seed = true }) {
    this.filePath = filePath;
    this.seed = seed;
    this.addresses = [];
    this._writeChain = Promise.resolve();
    this.mode = 'file';
    this.persistent = false;
  }

  async init() {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) throw new Error('Файл хранилища повреждён');
      this.addresses = parsed.map(toRecord);
    } catch (error) {
      if (error && error.code !== 'ENOENT') {
        console.warn(`[sadaka] Не удалось прочитать ${this.filePath}: ${error.message}. Создаём новый список.`);
      }
      this.addresses = this.seed ? cloneDemos() : [];
      await this._persist();
    }
    return this;
  }

  async list() {
    return sortAddresses(this.addresses).map((item) => ({ ...item }));
  }

  async add(input) {
    const record = {
      id: crypto.randomUUID(),
      city: input.city,
      address: input.address,
      who: input.who,
      category: input.category,
      description: input.description,
      contact: input.contact || '',
      isDemo: false,
      createdAt: new Date().toISOString(),
    };
    this.addresses.push(record);
    await this._persist();
    return { ...record };
  }

  async close() {}

  _persist() {
    const snapshot = JSON.stringify(this.addresses, null, 2);
    const filePath = this.filePath;
    this._writeChain = this._writeChain
      .catch(() => {})
      .then(async () => {
        const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
        await fs.writeFile(tempPath, snapshot, 'utf8');
        await fs.rename(tempPath, filePath);
      });
    return this._writeChain;
  }
}

function sslConfig(connectionString) {
  try {
    const url = new URL(connectionString);
    const mode = (url.searchParams.get('sslmode') || '').toLowerCase();
    const isLocal = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(url.hostname);
    if (isLocal || mode === 'disable') return false;
    return { rejectUnauthorized: false };
  } catch {
    return { rejectUnauthorized: false };
  }
}

/** Постоянное общее хранилище в PostgreSQL (например, бесплатный Neon). */
class PostgresStore {
  constructor({ connectionString, seed = true, PoolClass }) {
    this.connectionString = connectionString;
    this.seed = seed;
    this.mode = 'postgres';
    this.persistent = true;
    const Pool = PoolClass || require('pg').Pool;
    this.pool = new Pool({
      connectionString,
      ssl: sslConfig(connectionString),
      max: 3,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 10000,
      allowExitOnIdle: true,
    });
    this.pool.on('error', (error) => {
      console.error(`[sadaka] PostgreSQL pool error: ${error.message}`);
    });
  }

  async init() {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS addresses (
        id TEXT PRIMARY KEY,
        city TEXT NOT NULL,
        address TEXT NOT NULL,
        who TEXT NOT NULL,
        category TEXT NOT NULL,
        description TEXT NOT NULL,
        contact TEXT NOT NULL DEFAULT '',
        is_demo BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await this.pool.query('CREATE INDEX IF NOT EXISTS addresses_city_idx ON addresses (city)');

    if (this.seed) {
      const { rows } = await this.pool.query('SELECT COUNT(*)::int AS count FROM addresses');
      if (rows[0].count === 0) {
        for (const item of DEMO_ADDRESSES) {
          await this.pool.query(
            `INSERT INTO addresses (id, city, address, who, category, description, contact, is_demo, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE, $8)
             ON CONFLICT (id) DO NOTHING`,
            [
              item.id,
              item.city,
              item.address,
              item.who,
              item.category,
              item.description,
              item.contact || '',
              item.createdAt,
            ],
          );
        }
      }
    }
    return this;
  }

  async list() {
    const { rows } = await this.pool.query(
      `SELECT id, city, address, who, category, description, contact, is_demo, created_at
       FROM addresses
       ORDER BY is_demo ASC, created_at DESC`,
    );
    return rows.map((row) =>
      toRecord({
        id: row.id,
        city: row.city,
        address: row.address,
        who: row.who,
        category: row.category,
        description: row.description,
        contact: row.contact,
        isDemo: row.is_demo,
        createdAt: new Date(row.created_at).toISOString(),
      }),
    );
  }

  async add(input) {
    const record = {
      id: crypto.randomUUID(),
      city: input.city,
      address: input.address,
      who: input.who,
      category: input.category,
      description: input.description,
      contact: input.contact || '',
      isDemo: false,
      createdAt: new Date().toISOString(),
    };
    await this.pool.query(
      `INSERT INTO addresses (id, city, address, who, category, description, contact, is_demo, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, FALSE, $8)`,
      [
        record.id,
        record.city,
        record.address,
        record.who,
        record.category,
        record.description,
        record.contact,
        record.createdAt,
      ],
    );
    return { ...record };
  }

  async close() {
    await this.pool.end();
  }
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Выбирает хранилище: PostgreSQL при наличии DATABASE_URL, иначе общий
 * файл на сервере (он не переживает перезапуск контейнера).
 */
async function initStore({ logger = console, env = process.env, dataDir } = {}) {
  const connectionString = String(env.DATABASE_URL || '').trim();
  const seed = env.SEED_DEMOS !== '0';

  if (connectionString) {
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const store = new PostgresStore({ connectionString, seed });
      try {
        await store.init();
        return { store, storage: { mode: 'postgres', persistent: true } };
      } catch (error) {
        logger.error(`[sadaka] PostgreSQL: попытка ${attempt} не удалась — ${error.message}`);
        await store.close().catch(() => {});
        if (attempt < 2) await delay(800);
      }
    }
    logger.error('[sadaka] PostgreSQL недоступен, используется временное файловое хранилище');
  }

  const baseDir = dataDir || env.DATA_DIR || path.join(process.cwd(), 'data');
  const store = new FileStore({ filePath: path.join(baseDir, 'addresses.json'), seed });
  await store.init();
  return { store, storage: { mode: 'file', persistent: false } };
}

module.exports = {
  FileStore,
  PostgresStore,
  initStore,
  sortAddresses,
};
