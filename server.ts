import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { db, initDatabaseSchema } from './server/db.ts';
import { seedSystemMetadata } from './server/seed.ts';
import { apiRouter } from './server/routes.ts';

async function startServer() {
  initDatabaseSchema();
  seedSystemMetadata();

  const app = express();
  const PORT = Number(process.env.PORT || 3000);

  app.use(express.json({ limit: '2mb' }));

  // Healthcheck
  app.get('/api/v1/health', (_req, res) => {
    res.json({ status: 'ok', platform: 'Enterprise Intelligence OS', timestamp: new Date().toISOString() });
  });

  // Enterprise REST API v1
  app.use('/api/v1', apiRouter);

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd || !fs.existsSync(distDir)) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Enterprise Intelligence OS (EIOS) listening on http://0.0.0.0:${PORT}`);
  });

  const gracefulShutdown = () => {
    try {
      db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
      db.close();
    } catch {
      // Ignore shutdown cleanup errors
    }
    server.close(() => process.exit(0));
  };
  process.once('SIGINT', gracefulShutdown);
  process.once('SIGTERM', gracefulShutdown);
}

startServer().catch((err) => {
  console.error('Failed to start EIOS server:', err);
  process.exit(1);
});
