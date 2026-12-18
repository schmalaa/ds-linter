import { createDashboardRequestListener } from '../dist/server.js';
import { JsonFileDashboardStore, seedDemoDashboardData } from '../dist/store.js';

const store = new JsonFileDashboardStore('/tmp/ds-linter-dashboard.json');
let initializedPromise;

async function ensureSeeded() {
  if (!initializedPromise) {
    initializedPromise = (async () => {
      const repos = await store.listRepos();
      if (repos.length === 0) {
        await seedDemoDashboardData(store);
      }
    })();
  }
  return initializedPromise;
}

const listener = createDashboardRequestListener({
  store,
  apiToken: process.env.DASHBOARD_API_TOKEN,
  stripeSecretKey: process.env.STRIPE_SECRET_KEY,
  stripeTeamPriceId: process.env.STRIPE_TEAM_PRICE_ID,
  stripeEnterprisePriceId: process.env.STRIPE_ENTERPRISE_PRICE_ID,
});

export default async function handler(req, res) {
  await ensureSeeded();
  await listener(req, res);
}
