// Runs axe-core (WCAG 2.2 A and AA) on every screen in demo mode. Usage: npm run build && npm run a11y
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const root = resolve(import.meta.dirname, '..');
const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const server = await preview({ root, preview: { port: 4180, strictPort: true }, logLevel: 'error' });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'chrome' });
const screens = {
  setup: '',
  call: 'demo=call',
  'call, waiting': 'demo=call&state=sent',
  'call, coming': 'demo=call&state=coming',
  sound: 'demo=sound&state=feed',
  'sound, alert': 'demo=sound&state=event',
  caregiver: 'demo=caregiver',
  'caregiver, alarm': 'demo=caregiver&state=alert',
  night: 'demo=night&state=rest',
  relay: 'demo=relay',
  metrics: 'demo=call&screen=metrics&state=seed',
  settings: 'demo=call&screen=settings',
  'settings, caregiver': 'demo=caregiver&screen=settings',
  'call, Hindi': 'demo=call&lang=hi',
};
let bad = 0;
for (const [name, query] of Object.entries(screens)) {
  const page = await browser.newPage({ viewport: { width: 412, height: 915 }, reducedMotion: 'reduce', bypassCSP: true });
  await page.goto(`http://localhost:4180/?${query}`);
  await page.waitForTimeout(query.includes('coming') || query.includes('seed') || query.includes('alert') ? 5000 : 2000);
  await page.evaluate(axe);
  const { violations, incomplete } = await page.evaluate(() => window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }));
  bad += violations.length;
  console.log(`${violations.length ? 'FAIL' : 'PASS'}  ${name}  (${incomplete.length} need a human look)`);
  for (const v of violations) console.log(`      ${v.impact} ${v.id}: ${v.help}\n        ${v.nodes.slice(0, 3).map((n) => n.html.slice(0, 130)).join('\n        ')}`);
  await page.close();
}
await browser.close();
console.log(bad ? `${bad} problems` : 'no problems found');
process.exit(bad ? 1 : 0);
