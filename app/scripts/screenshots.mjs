// Renders the README images from demo mode in Chrome with phone emulation.
// Usage: npm run build && npm run screenshots
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const root = resolve(import.meta.dirname, '..');
const out = resolve(root, '..', 'docs', 'screenshots');
mkdirSync(join(out, 'frames'), { recursive: true });
const server = await preview({ root, preview: { port: 4179, strictPort: true }, logLevel: 'error' });
const base = 'http://localhost:4179/';
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });

const PHONE = [412, 892];
const WIDE = [1280, 800];
const shots = [
  ['setup', '', PHONE, 2500],
  ['call', 'demo=call', PHONE, 1300],
  ['call-sent', 'demo=call&state=sent', PHONE, 1500],
  ['call-coming', 'demo=call&state=coming', PHONE, 5500],
  ['call-rest', 'demo=call&state=rest', PHONE, 4000],
  ['call-hindi', 'demo=call&lang=hi', PHONE, 1300],
  ['sound', 'demo=sound&state=feed', PHONE, 6500],
  ['sound-alert', 'demo=sound', PHONE, 5500],
  ['caregiver', 'demo=caregiver', PHONE, 2500],
  ['caregiver-alarm', 'demo=caregiver&state=alert', PHONE, 4000],
  ['night', 'demo=night&state=rest', PHONE, 3000],
  ['relay', 'demo=relay', PHONE, 3000],
  ['metrics', 'demo=call&screen=metrics&state=seed', PHONE, 8000],
  ['settings', 'demo=call&screen=settings', PHONE, 2000],
  ['wide-call', 'demo=call', WIDE, 2500],
  ['wide-sound', 'demo=sound&state=feed', WIDE, 6500],
];
const only = process.argv[2];
for (const [name, query, [width, height], wait] of shots) {
  if (only && !name.startsWith(only)) continue;
  const mobile = width < 600;
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: mobile ? 2 : 1.5, isMobile: mobile, hasTouch: mobile });
  await page.goto(`${base}?${query}`);
  await page.waitForTimeout(wait);
  await page.screenshot({ path: join(out, `${name}.jpg`), type: 'jpeg', quality: 88 });
  await page.close();
  console.log(name);
}

if (!only || only === 'film') {
  // Frames of one call, from ready to "Anita is coming". Assembled by scripts/film.py.
  const page = await browser.newPage({ viewport: { width: PHONE[0], height: PHONE[1] }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await page.goto(`${base}?demo=call`);
  await page.waitForTimeout(2600);
  const t0 = Date.now();
  const times = [];
  let pressed = false;
  for (let i = 0; Date.now() - t0 < 11500; i++) {
    if (!pressed && Date.now() - t0 > 1500) {
      pressed = true;
      await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })));
      await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keyup', { key: ' ' })));
    }
    times.push(Date.now() - t0);
    await page.screenshot({ path: join(out, 'frames', `${String(i).padStart(3, '0')}.jpg`), type: 'jpeg', quality: 92 });
  }
  writeFileSync(join(out, 'frames', 'times.json'), JSON.stringify(times));
  console.log('film', times.length, 'frames');
}

if (!only || only === 'hero') {
  const img = (n) => `data:image/jpeg;base64,${readFileSync(join(out, `${n}.jpg`)).toString('base64')}`;
  const font = readFileSync(join(root, 'node_modules/@fontsource-variable/urbanist/files/urbanist-latin-wght-normal.woff2')).toString('base64');
  const phones = ['caregiver', 'call', 'call-coming', 'sound', 'night'];
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1.5 });
  await page.setContent(`<style>
    @font-face{font-family:U;src:url(data:font/woff2;base64,${font});font-weight:100 900}
    body{margin:0;width:1600px;height:900px;overflow:hidden;background:radial-gradient(90% 70% at 50% 112%,#a3400a,#2a1006 45%,#070504 78%);font-family:U;color:#f5f1ed;position:relative}
    h1{position:absolute;left:70px;top:46px;margin:0;font-size:74px;font-weight:500;letter-spacing:-.04em;line-height:.95}
    p{position:absolute;right:70px;top:62px;margin:0;width:400px;font-size:22px;line-height:1.35;color:#c9c0b8;text-align:right}
    .r{position:absolute;left:50%;top:228px;transform:translateX(-50%);display:flex;gap:26px;align-items:flex-start}
    .p{width:272px;height:589px;border-radius:40px;overflow:hidden;background:#000;box-shadow:0 0 0 2px #3b2a20,0 0 0 9px #0b0807,0 40px 90px rgba(0,0,0,.7)}
    .p img{width:100%;display:block}
    .p:nth-child(odd){margin-top:58px}.p:nth-child(3){margin-top:0;box-shadow:0 0 0 2px #7a3a14,0 0 0 9px #0b0807,0 0 140px rgba(242,100,20,.55)}.p:nth-child(2n){margin-top:30px}
  </style><h1>Home Alert Hub</h1><p>One press calls for help. The whole screen lights up when someone is coming.</p><div class="r">${phones.map((n) => `<div class="p"><img src="${img(n)}"></div>`).join('')}</div>`);
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(out, 'hero.jpg'), type: 'jpeg', quality: 90 });
  console.log('hero');
}
await browser.close();
await new Promise((r) => server.httpServer.close(r));
process.exit(0);
