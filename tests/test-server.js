'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { createApp } = require('../server/app');
const { FileStore } = require('../server/store');

const dataDir = path.join(__dirname, '..', '.test-data');
const port = Number(process.env.TEST_PORT) || 4173;

fs.rmSync(dataDir, { recursive: true, force: true });

async function main() {
  const store = new FileStore({ filePath: path.join(dataDir, 'addresses.json'), seed: true });
  await store.init();
  const app = createApp({ store, storage: { mode: 'file', persistent: false } });
  const server = app.listen(port, '127.0.0.1', () => {
    console.log(`[sadaka-test] http://127.0.0.1:${port}`);
  });
  const stop = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
