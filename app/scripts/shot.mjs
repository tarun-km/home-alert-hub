// One screen in real Chrome with phone emulation. Development helper:
//   node scripts/shot.mjs out.png "demo=call" [412x915] [waitMs] [soft] [click text ...]
import { chromium } from 'playwright-core';
const [out, query = '', size = '412x915', wait = '2500', gpu = '', ...clicks] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
const soft = gpu === 'soft';
const browser = await chromium.launch({
  channel: 'chrome',
  args: [...(soft ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist']), '--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
});
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: width < 600, hasTouch: width < 600 });
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text().slice(0, 300)));
page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
await page.goto((process.env.BASE ?? 'http://localhost:5173/') + (query ? '?' + query : ''));
await page.waitForTimeout(Number(wait));
for (const c of clicks) {
  if (c.startsWith('key:')) await page.keyboard.press(c.slice(4));
  else if (c.startsWith('wait:')) await page.waitForTimeout(Number(c.slice(5)));
  else if (c.startsWith('fill:')) await page.locator('input:visible').first().fill(c.slice(5));
  else if (c.startsWith('scroll:')) await page.evaluate((y) => window.scrollTo(0, y), Number(c.slice(7)));
  else await page.getByRole('button', { name: c }).first().click();
  await page.waitForTimeout(500);
}
if (process.env.FPS) console.log(await page.evaluate(() => new Promise((r) => { let n = 0; const t = performance.now(); const f = () => (n++, performance.now() - t < 3000 ? requestAnimationFrame(f) : r(`fps ${(n / 3).toFixed(0)} perf=${document.documentElement.dataset.perf} canvas=${document.querySelector('canvas').width}x${document.querySelector('canvas').height}`)); requestAnimationFrame(f); })));
await page.screenshot({ path: out, fullPage: process.env.FULL === '1' });
await browser.close();
