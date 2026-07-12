import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const FRONTEND_URL = process.env.DEMO_FRONTEND_URL || 'https://fan-product-dun.vercel.app';
const API_URL = process.env.DEMO_API_URL || 'https://momentum-league-api-production.up.railway.app';
const WALLET = 'HvCarSScyaWEBWmevCKTgc55L54GNotqhnZRt7us63TL';
const outputDir = path.join(process.cwd(), 'public', 'video-assets');
const screenshotDir = path.join(outputDir, 'screenshots');

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchJson(url) {
  const response = await fetch(url);
  const body = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, body };
}

async function clickByText(page, text) {
  const button = page.getByRole('button', { name: new RegExp(text, 'i') }).first();
  await button.click({ timeout: 10000 });
  await delay(1000);
}

async function screenshot(page, name) {
  await page.screenshot({
    path: path.join(screenshotDir, `${name}.png`),
    fullPage: false
  });
}

await fs.mkdir(screenshotDir, { recursive: true });

const [health, live, replay] = await Promise.all([
  fetchJson(`${API_URL}/api/health`),
  fetchJson(`${API_URL}/api/live`),
  fetchJson(`${API_URL}/api/live/replay`)
]);

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
  reducedMotion: 'reduce'
});

await context.addInitScript((wallet) => {
  const publicKey = {
    toString: () => wallet,
    toBase58: () => wallet
  };

  window.solana = {
    isPhantom: true,
    isSolflare: true,
    publicKey,
    connect: async () => ({ publicKey }),
    signMessage: async () => ({
      publicKey,
      signature: new Uint8Array(Array.from({ length: 64 }, (_, index) => index + 1))
    })
  };
}, WALLET);

const page = await context.newPage();
await page.goto(FRONTEND_URL, { waitUntil: 'networkidle', timeout: 60000 });
await delay(2000);
await screenshot(page, '01-live-matchroom');

await clickByText(page, 'Connect wallet|Wallet|Sign in');
await screenshot(page, '02-wallet-signed');

await clickByText(page, 'Games');
await screenshot(page, '03-games');
await clickByText(page, 'Goal next');
await delay(1200);
await screenshot(page, '04-prediction-locked');

await clickByText(page, 'Penalty');
await screenshot(page, '05-penalty-ready');
await clickByText(page, 'Left corner');
await delay(1200);
await screenshot(page, '06-penalty-shot');

await clickByText(page, 'Rooms');
await page.getByLabel(/room name/i).fill(`Judge Demo Room ${Date.now().toString().slice(-5)}`);
await clickByText(page, 'Create room');
await delay(1500);
await screenshot(page, '07-room-created');

await clickByText(page, 'Standings');
await clickByText(page, 'New take');
await screenshot(page, '08-standings-pundit');

await clickByText(page, 'Setup');
await page.getByLabel(/devnet wallet public key/i).fill(WALLET);
await clickByText(page, 'Preview activation plan');
await delay(1500);
await screenshot(page, '09-setup-activation');

await browser.close();

const metadata = {
  capturedAt: new Date().toISOString(),
  frontendUrl: FRONTEND_URL,
  apiUrl: API_URL,
  activationWallet: WALLET,
  health,
  live,
  replay,
  screenshots: [
    '01-live-matchroom.png',
    '02-wallet-signed.png',
    '03-games.png',
    '04-prediction-locked.png',
    '05-penalty-ready.png',
    '06-penalty-shot.png',
    '07-room-created.png',
    '08-standings-pundit.png',
    '09-setup-activation.png'
  ]
};

await fs.writeFile(path.join(outputDir, 'metadata.json'), JSON.stringify(metadata, null, 2));
console.log(`Captured demo assets in ${outputDir}`);
