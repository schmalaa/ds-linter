import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDashboardServer } from './server.js';
import {
  type DashboardStore,
  JsonFileDashboardStore,
  MemoryDashboardStore,
  seedDemoDashboardData,
} from './store.js';

export * from './store.js';
export * from './billing.js';
export * from './server.js';

export interface StartDashboardOptions {
  port?: number;
  host?: string;
  dataFilePath?: string;
  useMemoryStore?: boolean;
  seedDemo?: boolean;
  apiToken?: string;
  stripeSecretKey?: string;
  stripeTeamPriceId?: string;
  stripeEnterprisePriceId?: string;
}

export async function startDashboard(options: StartDashboardOptions = {}): Promise<{
  url: string;
  close: () => Promise<void>;
}> {
  const port = options.port ?? Number(process.env.PORT ?? 4174);
  const host = options.host ?? process.env.HOST ?? '127.0.0.1';
  const useMemory = options.useMemoryStore ?? process.env.DS_LINTER_DASHBOARD_MEMORY === '1';

  const store: DashboardStore = useMemory
    ? new MemoryDashboardStore()
    : new JsonFileDashboardStore(
        options.dataFilePath ??
          process.env.DS_LINTER_DASHBOARD_DATA ??
          resolve(process.cwd(), '.ds-linter-dashboard', 'store.json'),
      );

  const shouldSeed = options.seedDemo ?? process.env.DS_LINTER_SEED_DEMO !== '0';
  if (shouldSeed) {
    await seedDemoDashboardData(store);
  }

  const server = createDashboardServer({
    store,
    apiToken: options.apiToken ?? process.env.DS_LINTER_API_TOKEN,
    stripeSecretKey: options.stripeSecretKey ?? process.env.STRIPE_SECRET_KEY,
    stripeTeamPriceId: options.stripeTeamPriceId ?? process.env.STRIPE_TEAM_PRICE_ID,
    stripeEnterprisePriceId:
      options.stripeEnterprisePriceId ?? process.env.STRIPE_ENTERPRISE_PRICE_ID,
  });

  await new Promise<void>((resolveListen, rejectListen) => {
    server.once('error', rejectListen);
    server.listen(port, host, () => {
      server.off('error', rejectListen);
      resolveListen();
    });
  });

  const displayHost = host === '127.0.0.1' ? 'localhost' : host;
  const address = server.address();
  const actualPort = typeof address === 'object' && address !== null ? address.port : port;
  const url = `http://${displayHost}:${actualPort}`;

  return {
    url,
    close: () =>
      new Promise<void>((resolveClose, rejectClose) => {
        server.close((err) => {
          if (err) {
            rejectClose(err);
            return;
          }
          resolveClose();
        });
      }),
  };
}

function isDirectEntrypoint(): boolean {
  const entry = process.argv[1];
  if (!entry) {
    return false;
  }
  return resolve(entry) === resolve(fileURLToPath(import.meta.url));
}

if (isDirectEntrypoint()) {
  startDashboard()
    .then(({ url, close }) => {
      process.stdout.write(`ds-linter Agent-Readiness Dashboard running at ${url}\n`);

      const shutdown = (): void => {
        close()
          .then(() => process.exit(0))
          .catch(() => process.exit(1));
      };

      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
    })
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      process.stderr.write(`Failed to start dashboard: ${message}\n`);
      process.exit(1);
    });
}
