'use strict';

const { createApp } = require('./app');
const { initStore } = require('./store');

const PORT = Number(process.env.PORT) || 8080;
const HOST = '0.0.0.0';

async function main() {
  const { store, storage } = await initStore({ logger: console });
  console.log(
    `[sadaka] хранилище: ${storage.mode}${storage.persistent ? ' (постоянное)' : ' (временное, до перезапуска)'}`,
  );

  const app = createApp({ store, storage });
  const server = app.listen(PORT, HOST, () => {
    console.log(`[sadaka] сервер слушает http://${HOST}:${PORT}`);
  });
  server.requestTimeout = 30000;
  server.headersTimeout = 35000;

  let stopping = false;
  const shutdown = (signal) => {
    if (stopping) return;
    stopping = true;
    console.log(`[sadaka] получен ${signal}, останавливаемся…`);
    const force = setTimeout(() => process.exit(1), 8000);
    force.unref();
    server.close(async () => {
      try {
        await store.close();
      } catch {
        // ignore
      }
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((error) => {
  console.error(`[sadaka] не удалось запустить сервер: ${error && error.stack ? error.stack : error}`);
  process.exit(1);
});
