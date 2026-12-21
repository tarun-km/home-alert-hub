// End-to-end check of the Windows app over a real ntfy server: two separate copies of the app,
// driven through the real interface. Usage: npm run build && node scripts/e2e-ntfy.mjs
// Set APP to a packaged .exe to test that instead.
//   NTFY=local   runs against a small test server on this computer's network address (used in CI)
//   NTFY=<url>   runs against your own ntfy server
// Creates a random throwaway household. Sends about fifteen messages.
import { mkdtempSync } from 'node:fs';
import { networkInterfaces, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron } from 'playwright-core';
import electron from 'electron';
import { startMiniNtfy } from './mini-ntfy.mjs';

const root = resolve(import.meta.dirname, '..');
const mini = process.env.NTFY === 'local' ? await startMiniNtfy() : null;
// Use the network address, not localhost: that is what a phone or PC at home would really connect to.
const lan = Object.values(networkInterfaces()).flat().find((i) => i.family === 'IPv4' && !i.internal)?.address ?? '127.0.0.1';
const server = mini ? `http://${lan}:${mini.port}` : (process.env.NTFY ?? 'https://ntfy.sh');
console.log('server', server);
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const apps = [];
const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};
const seen = async (page, text, timeout = 20000) => {
  const t0 = Date.now();
  await page.getByText(text).first().waitFor({ timeout });
  return Date.now() - t0;
};

async function device() {
  const profile = '--user-data-dir=' + mkdtempSync(join(tmpdir(), 'hah-e2e-'));
  const app = await _electron.launch(process.env.APP ? { executablePath: process.env.APP, args: [profile], env } : { executablePath: electron, args: [root, profile], env });
  apps.push(app);
  const page = await app.firstWindow();
  page.on('pageerror', (e) => check('no page errors', false, e.message));
  await page.getByText('Who is this device for?').waitFor();
  return page;
}

// 1. The person's bedside phone starts a new home.
const bed = await device();
await bed.locator('.bento .tile').first().click();
if (server === 'https://ntfy.sh') await bed.getByRole('button', { name: 'Set up a new home' }).click();
else {
  const fresh = 'hah-' + Array.from({ length: 20 }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[Math.floor(Math.random() * 31)]).join('');
  await bed.locator('input').first().fill(`${server}/${fresh}`);
  await bed.getByRole('button', { name: 'Join', exact: true }).click();
  globalThis.code = `${server}/${fresh}`;
}
await bed.locator('input').first().fill('Ravi');
let code = globalThis.code;
if (!code) {
  await bed.getByRole('button', { name: 'Next' }).click();
  code = (await bed.locator('.code').innerText()).trim();
}
await bed.getByRole('button', { name: 'Start' }).click();
check('bedside device is set up with a private code', /hah(-?[a-z0-9]{4}){5}$/.test(code));

// 2. The caregiver joins with that code.
const care = await device();
await care.getByRole('button', { name: /^Caregiver/ }).click();
await care.locator('input').first().fill(code);
await care.getByRole('button', { name: 'Join', exact: true }).click();
await care.locator('input').first().fill('Anita');
await care.getByRole('button', { name: 'Start' }).click();
await seen(care, 'All calm');
await seen(care, 'Connected');
await seen(bed, 'Connected');
await seen(bed, 'Will reach Anita');
check('bedside screen shows who will be reached', true);

// 3. One switch press. The alarm rings on the other phone.
await bed.keyboard.press('Space');
const rang = await seen(care, 'Ravi needs help');
check('one press rings the caregiver phone', rang < 10000, `${rang} ms`);
const saw = await seen(bed, 'Seen by Anita');
check('the person sees that Anita got it', true, `${saw} ms`);

// 4. The caregiver answers. The person is told who is coming.
await care.getByRole('button', { name: 'On my way' }).click();
const told = await seen(bed, 'Anita is coming');
check('the person is told who is coming', told < 10000, `${told} ms`);
await bed.keyboard.press('Space'); // OK
await seen(bed, 'Call for help');
check('one press on the same switch returns to ready', true);

// 5. "I can't go" calls again at once.
await bed.waitForTimeout(600);
await bed.keyboard.press('Space');
await seen(care, 'Ravi needs help');
await care.getByRole('button', { name: 'I can’t go' }).click();
const again = await seen(bed, 'Anita cannot come');
check('"I can\'t go" triggers the next call at once', again < 10000, `${again} ms`);

// 6. A caregiver who only has the ntfy app answers from the notification button.
const topic = 'hah-' + code.replace(/^.*hah-/, '').replace(/-/g, '');
const feed = await (await fetch(`${server}/${topic}/json?poll=1&since=5m`)).text();
const last = JSON.parse(feed.trim().split('\n').at(-1));
const action = last.actions?.[0];
check('the push has a title, max priority and an answer button', last.title.includes('Ravi needs help') && last.priority === 5 && action?.label === 'On my way', last.title);
await fetch(action.url, { method: action.method, body: action.body });
const viaApp = await seen(bed, 'Someone is coming');
check('answering from the plain ntfy app reaches the bedside', viaApp < 10000, `${viaApp} ms`);

await Promise.all(apps.map((a) => a.close()));
mini?.close();
const failed = results.filter((x) => !x).length;
console.log(failed ? `${failed} failed` : `all ${results.length} checks passed`);
process.exit(failed ? 1 : 0);
