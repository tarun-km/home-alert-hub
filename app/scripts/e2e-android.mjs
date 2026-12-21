// End-to-end check of the Android app on an emulator or device with a debug build installed.
//   npm run android:sync && cd android && ./gradlew installDebug
//   node scripts/e2e-android.mjs            (10.0.2.2 is the computer, seen from an emulator)
// Makes a real call from the app, answers it like the ntfy app would, and saves screenshots.
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { _android } from 'playwright-core';
import { startMiniNtfy } from './mini-ntfy.mjs';

const pkg = 'org.opensourcearena.homealerthub';
const out = resolve(process.env.OUT ?? 'e2e-android');
mkdirSync(out, { recursive: true });
const adb = (...args) => execFileSync('adb', args, { maxBuffer: 64 * 1024 * 1024 });
const shot = (name) => writeFileSync(join(out, `${name}.png`), adb('exec-out', 'screencap', '-p'));
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};
const until = async (fn, ms = 20000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const v = fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 50));
  }
  return null;
};

const mini = await startMiniNtfy();
const host = process.env.HOST_IP ?? '10.0.2.2';
const topic = 'hah-' + Array.from({ length: 20 }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[Math.floor(Math.random() * 31)]).join('');

const [device] = await _android.devices();
if (!device) throw new Error('No Android device');
console.log('device', device.model());
adb('shell', 'pm', 'clear', pkg);
adb('shell', 'am', 'start', '-n', `${pkg}/.MainActivity`);
const page = await (await device.webView({ pkg }, { timeout: 60000 })).page();
page.on('pageerror', (e) => check('no page errors', false, e.message));

try {
  await page.getByText('Who is this device for?').waitFor({ timeout: 60000 });
  await page.waitForTimeout(2500);
  console.log('INFO  lens drawn with', (await page.evaluate(() => document.documentElement.dataset.gl)) === 'on' ? 'WebGL' : 'CSS (no graphics chip)');
  shot('1-setup');
  await page.locator('.bento .tile').first().click();
  await page.locator('input').first().fill(`http://${host}:${mini.port}/${topic}`);
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  await page.locator('input').first().fill('Ravi');
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByText('Connected').first().waitFor({ timeout: 30000 });
  check('connected to a server on the local network', true);
  await page.waitForTimeout(1500);
  shot('2-ready');

  // A hardware switch: switch interfaces type a key, exactly like this.
  const t0 = Date.now();
  adb('shell', 'input', 'keyevent', 'KEYCODE_SPACE');
  const push = await until(() => mini.messages.find((m) => m.topic === topic));
  check('one switch press sends the call', !!push, push ? `${Date.now() - t0} ms, "${push.title}"` : `refused: ${mini.refused.join(', ') || 'nothing arrived'}`);
  check('the server saw an app, not a web page', mini.refused.length === 0, mini.refused.join(', '));
  await page.waitForTimeout(1500);
  shot('3-calling');

  if (push) {
    const { url, method, body } = push.actions[0];
    await fetch(url.replace(host, '127.0.0.1'), { method, body });
    await page.getByText('Someone is coming').first().waitFor({ timeout: 20000 });
    check('the answer reaches the bedside', true);
    await page.waitForTimeout(2000);
    shot('4-coming');
  }
} catch (e) {
  check('completed', false, e.message.split('\n')[0]);
  shot('failure');
}
await device.close();
mini.close();
console.log(failed ? `${failed} failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
