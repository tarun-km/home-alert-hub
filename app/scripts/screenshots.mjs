// Renders the README screenshots from demo mode, using the desktop app itself (Electron),
// so phone-sized screens render at exactly 412 x 915. Usage:
//   npm run build && node scripts/screenshots.mjs
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import electron from 'electron';

const root = resolve(import.meta.dirname, '..');
const out = resolve(root, '..', 'docs', 'screenshots');
mkdirSync(out, { recursive: true });

const PHONE = '412x915';
const shots = [
  ['01-setup', '', PHONE, 1500],
  ['02-call', 'demo=call', PHONE, 1200],
  ['03-call-coming', 'demo=call&state=coming', PHONE, 4500],
  ['04-call-hindi', 'demo=call&lang=hi', PHONE, 1200],
  ['05-sound', 'demo=sound&state=feed', PHONE, 15000],
  ['06-sound-alert', 'demo=sound&state=event', PHONE, 2000],
  ['07-caregiver-alarm', 'demo=caregiver&state=alert', PHONE, 3000],
  ['08-caregiver-dashboard', 'demo=caregiver', '1280x860', 2500],
  ['09-night', 'demo=night', PHONE, 1500],
  ['10-night-reassure', 'demo=night&state=event', PHONE, 3000],
  ['11-relay', 'demo=relay', PHONE, 2500],
  ['12-metrics', 'demo=call&screen=metrics&state=seed', PHONE, 8000],
  ['13-settings', 'demo=call&screen=settings', PHONE, 1200],
];

for (const [name, query, size, wait] of shots) {
  const file = join(out, `${name}.png`);
  execFileSync(electron, [root, '--force-device-scale-factor=2'], {
    env: { ...process.env, HAH_CAPTURE: file, HAH_QUERY: query, HAH_SIZE: size, HAH_WAIT_MS: String(wait) },
    stdio: 'ignore',
    timeout: wait + 30000,
  });
  console.log('saved', file);
}
