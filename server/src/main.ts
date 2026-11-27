import { config } from './config';
import { createApp } from './app';

const instance = createApp();
instance.server.listen(config.port, () => {
  console.log(`Raahgir listening on http://localhost:${config.port} (payments: ${config.payments.mode}, db: ${config.dbPath})`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => void instance.close().then(() => process.exit(0)));
}
