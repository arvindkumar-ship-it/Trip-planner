import { config } from './config';
import { createApp } from './app';
import { startMailer } from './mailer';

const instance = createApp();
const stopMailer = startMailer(instance.app.db);
instance.server.listen(config.port, () => {
  console.log(`Raahgir listening on http://localhost:${config.port} (payments: ${config.payments.mode}, db: ${config.dbPath})`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    stopMailer();
    void instance.close().then(() => process.exit(0));
  });
}