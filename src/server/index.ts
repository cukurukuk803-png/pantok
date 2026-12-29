import { createApp } from './app';
import { CATEGORIES, PORT } from './config';
import { startScheduler } from './scheduler';
import { warmFeed } from './routes/feed';
import { log } from './util';

process.on('unhandledRejection', (error) => {
  log('unhandled rejection:', error instanceof Error ? error.message : error);
});
process.on('uncaughtException', (error) => {
  log('uncaught exception:', error.message);
});

const app = createApp();
const server = app.listen(PORT, () => {
  log(`listening on http://localhost:${PORT}`);
  if (process.env.PANTOK_BACKGROUND !== '0') {
    startScheduler();
    setTimeout(() => warmFeed(CATEGORIES.map((category) => category.id)), 2000).unref();
  }
});
server.requestTimeout = 120000;
server.headersTimeout = 25000;
server.keepAliveTimeout = 65000;

function shutdown(signal: string): void {
  log(`${signal} received — shutting down gracefully`);
  server.close(() => {
    log('server closed');
    process.exit(0);
  });
  setTimeout(() => {
    log('forced exit after timeout');
    process.exit(1);
  }, 10000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
