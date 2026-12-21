/** Random ids and household codes. Uses crypto.getRandomValues, available in browsers, Electron and Node 20. */

const BASE32 = 'abcdefghijkmnpqrstuvwxyz23456789'; // no l, o, 0, 1: easy to read aloud and type

export function randomString(length: number, alphabet = BASE32): string {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

export function newAlertId(): string {
  return randomString(10);
}

export function newDeviceId(): string {
  return randomString(8);
}

/**
 * A household topic: 20 random characters from a 32-letter alphabet is 100 bits.
 * Anyone who knows it can read and send alerts, so it is treated like a password.
 */
export function newHouseholdTopic(): string {
  return 'hah-' + randomString(20);
}

/** Format a topic for people: hah-abcd-efgh-ijkm-npqr-stuv */
export function formatTopic(topic: string): string {
  const body = topic.replace(/^hah-/, '');
  return 'hah-' + (body.match(/.{1,4}/g) ?? []).join('-');
}

/**
 * Accepts what a person might paste or type: a formatted code, the raw topic,
 * or an ntfy URL such as https://ntfy.sh/hah-xxxx. Returns server and topic.
 */
export function parseHouseholdCode(input: string, defaultServer: string): { server: string; topic: string } | null {
  const text = input.trim();
  if (!text) return null;
  const url = text.match(/^(https?:\/\/[^/\s]+)\/(hah-[a-z0-9-]+)/i);
  if (url) {
    const topic = normaliseTopic(url[2]);
    return topic ? { server: url[1], topic } : null;
  }
  const topic = normaliseTopic(text);
  return topic ? { server: defaultServer, topic } : null;
}

function normaliseTopic(raw: string): string | null {
  const lower = raw.toLowerCase().replace(/\s+/g, '');
  if (!lower.startsWith('hah')) return null;
  const body = lower.replace(/^hah-?/, '').replace(/-/g, '');
  if (body.length < 12 || !/^[a-z0-9]+$/.test(body)) return null;
  return 'hah-' + body;
}

export function controlTopic(topic: string): string {
  return topic + '-ctl';
}
