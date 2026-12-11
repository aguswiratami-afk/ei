import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { db, initDatabaseSchema } from './server/db.ts';
import { seedSystemMetadata } from './server/seed.ts';
import { seedEconomicMetadata } from './server/seedEconomic.ts';
import { seedTransmissionMetadata } from './server/seedTransmission.ts';
import { seedScenarioLabMetadata } from './server/seedScenarioLab.ts';
import { seedSensitivityMetadata } from './server/seedSensitivity.ts';
import { seedOntologyGraphMetadata } from './server/seedOntologyGraph.ts';
import { ensureInitialSnapshots } from './server/engines/economicOntologyEngine.ts';
import { seedResearchCopilotMetadata } from './server/seedResearchCopilot.ts';
import { seedKnowledgeCenterMetadata } from './server/seedKnowledgeCenter.ts';
import { seedDemographicRegionalMetadata } from './server/seedDemographicRegional.ts';
import { seedInvestmentDecisionMetadata } from './server/seedInvestmentDecision.ts';
import { apiRouter } from './server/routes.ts';

async function startServer() {
  initDatabaseSchema();
  seedSystemMetadata();
  seedEconomicMetadata();
  seedTransmissionMetadata();
  seedScenarioLabMetadata();
  seedSensitivityMetadata();
  seedOntologyGraphMetadata();
  ensureInitialSnapshots();
  seedResearchCopilotMetadata();
  seedKnowledgeCenterMetadata();
  seedDemographicRegionalMetadata();
  seedInvestmentDecisionMetadata();

  const app = express();
  const PORT = Number(process.env.PORT || 3000);

  app.use(express.json({ limit: '15mb' }));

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
    // Non-blocking warm-up for public economic observations if DB is fresh
    try {
      const obsCnt = (db.prepare(`SELECT COUNT(*) as cnt FROM economic_observations`).get() as { cnt: number }).cnt;
      if (obsCnt === 0) {
        import('./server/services/economicConnectors.ts').then(async ({ syncWorldBankConnector, syncFrankfurterFxConnector }) => {
          await Promise.allSettled([
            syncWorldBankConnector('SYSTEM_WARMUP'),
            syncFrankfurterFxConnector('SYSTEM_WARMUP'),
          ]);
        }).catch(() => {});
      }
    } catch {
      // Ignore warm-up check errors
    }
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
