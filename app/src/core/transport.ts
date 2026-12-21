/**
 * Transports carry messages between devices.
 * - NtfyTransport: the real one. ntfy is open source and can be self-hosted.
 *   Since 16 December 2026 the public ntfy.sh server refuses messages published by web pages
 *   (https://docs.ntfy.sh/publish/#publishing-from-a-website). Installed apps are welcome, so the
 *   Windows and Android apps publish from their native side (`HttpSend`), never from the web layer.
 * - LoopbackTransport: in-memory plus BroadcastChannel, for demo mode, screenshots and tests.
 */

export interface NtfyAction {
  action: 'http' | 'view';
  label: string;
  url: string;
  method?: string;
  body?: string;
  clear?: boolean;
}

export interface PublishOptions {
  topic: string;
  message: string;
  title?: string;
  priority?: 1 | 2 | 3 | 4 | 5;
  tags?: string[];
  click?: string;
  actions?: NtfyAction[];
}

export interface IncomingMessage {
  id: string;
  topic: string;
  /** Server time, epoch ms. */
  time: number;
  message: string;
  title?: string;
  click?: string;
  priority?: number;
  tags?: string[];
}

export type LinkState = 'connecting' | 'open' | 'offline';

export interface Quota {
  limit: number;
  remaining: number;
}

export interface Transport {
  readonly name: string;
  /** Messages left today, where the server says so. */
  quota?(): Promise<Quota | null>;
  publish(options: PublishOptions): Promise<void>;
  subscribe(
    topics: string[],
    onMessage: (m: IncomingMessage) => void,
    onState?: (s: LinkState) => void,
    sinceSeconds?: number,
  ): () => void;
}

export interface HttpRequest {
  url: string;
  method: 'GET' | 'POST';
  headers: Record<string, string>;
  body?: string;
}
export interface HttpResponse {
  status: number;
  text: string;
}
export type HttpSend = (request: HttpRequest) => Promise<HttpResponse>;

const SEND_TIMEOUT_MS = 8000;

/** Plain web fetch: used in the browser, where only self-hosted servers accept it. */
export const webSend: HttpSend = async (r) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);
  try {
    const res = await fetch(r.url, { method: r.method, headers: r.headers, body: r.body, signal: controller.signal });
    return { status: res.status, text: await res.text() };
  } finally {
    clearTimeout(timer);
  }
};

export class NtfyTransport implements Transport {
  readonly name = 'ntfy';

  constructor(
    private readonly server: string,
    private readonly token = '',
    private readonly send: HttpSend = webSend,
  ) {}

  get baseUrl(): string {
    return this.server.replace(/\/+$/, '');
  }

  async publish(o: PublishOptions): Promise<void> {
    const body: Record<string, unknown> = { topic: o.topic, message: o.message };
    if (o.title) body.title = o.title;
    if (o.priority) body.priority = o.priority;
    if (o.tags?.length) body.tags = o.tags;
    if (o.click) body.click = o.click;
    if (o.actions?.length) body.actions = o.actions;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    const res = await this.send({ url: this.baseUrl + '/', method: 'POST', headers, body: JSON.stringify(body) });
    if (res.status === 429) throw new Error('quota');
    if (res.status < 200 || res.status > 299) throw new Error(`ntfy answered ${res.status}`);
  }

  async quota(): Promise<Quota | null> {
    try {
      const headers: Record<string, string> = this.token ? { Authorization: `Bearer ${this.token}` } : {};
      const res = await this.send({ url: this.baseUrl + '/v1/account', method: 'GET', headers });
      if (res.status !== 200) return null;
      const data = JSON.parse(res.text) as { limits?: { messages?: number }; stats?: { messages_remaining?: number } };
      const limit = data.limits?.messages;
      const remaining = data.stats?.messages_remaining;
      return typeof limit === 'number' && typeof remaining === 'number' && limit > 0 ? { limit, remaining } : null;
    } catch {
      return null;
    }
  }

  subscribe(
    topics: string[],
    onMessage: (m: IncomingMessage) => void,
    onState?: (s: LinkState) => void,
    sinceSeconds = 1800,
  ): () => void {
    let closed = false;
    let source: EventSource | null = null;
    let lastId = '';
    let retryMs = 1000;
    let retryHandle: ReturnType<typeof setTimeout> | undefined;
    const seen = new Set<string>();

    const open = () => {
      if (closed) return;
      onState?.('connecting');
      const params = new URLSearchParams();
      params.set('since', lastId || `${Math.max(1, Math.round(sinceSeconds))}s`);
      if (this.token) params.set('auth', toAuthParam(this.token));
      const url = `${this.baseUrl}/${topics.join(',')}/sse?${params.toString()}`;
      source = new EventSource(url);
      source.onopen = () => {
        retryMs = 1000;
        onState?.('open');
      };
      source.onmessage = (ev) => {
        try {
          const data = JSON.parse(ev.data);
          if (data.event !== 'message' || seen.has(data.id)) return;
          seen.add(data.id);
          if (seen.size > 2000) seen.clear();
          lastId = data.id;
          onMessage({
            id: data.id,
            topic: data.topic,
            time: (data.time ?? Date.now() / 1000) * 1000,
            message: data.message ?? '',
            title: data.title,
            click: data.click,
            priority: data.priority,
            tags: data.tags,
          });
        } catch {
          /* ignore malformed frames */
        }
      };
      source.onerror = () => {
        // Close and reopen ourselves, so we resume from the last message id instead of replaying.
        source?.close();
        source = null;
        onState?.('offline');
        if (!closed) {
          retryHandle = setTimeout(open, retryMs);
          retryMs = Math.min(retryMs * 2, 30000);
        }
      };
    };

    open();
    return () => {
      closed = true;
      if (retryHandle) clearTimeout(retryHandle);
      source?.close();
    };
  }
}

/** ntfy accepts the Authorization header as a base64url query parameter for EventSource. */
export function toAuthParam(token: string): string {
  const raw = `Bearer ${token}`;
  const b64 = typeof btoa === 'function' ? btoa(raw) : Buffer.from(raw).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

type Listener = { topics: Set<string>; onMessage: (m: IncomingMessage) => void };

/** In-memory bus shared by every LoopbackTransport in this page, mirrored to other tabs. */
class LoopbackBus {
  listeners = new Set<Listener>();
  history: IncomingMessage[] = [];
  channel: BroadcastChannel | null =
    typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('home-alert-hub-demo') : null;
  counter = 0;

  constructor() {
    this.channel?.addEventListener('message', (ev) => this.deliver(ev.data as IncomingMessage, false));
  }

  deliver(m: IncomingMessage, broadcast: boolean) {
    this.history.push(m);
    if (this.history.length > 500) this.history.shift();
    if (broadcast) this.channel?.postMessage(m);
    for (const l of [...this.listeners]) if (l.topics.has(m.topic)) l.onMessage(m);
  }
}

let bus: LoopbackBus | null = null;
function getBus(): LoopbackBus {
  bus ??= new LoopbackBus();
  return bus;
}

export class LoopbackTransport implements Transport {
  readonly name = 'demo';
  /** Simulated network delay, so latency metrics look like real use in demos. */
  constructor(private readonly delayMs = 350) {}

  publish(o: PublishOptions): Promise<void> {
    const b = getBus();
    const m: IncomingMessage = {
      id: `loop${Date.now()}${b.counter++}`,
      topic: o.topic,
      time: Date.now(),
      message: o.message,
      title: o.title,
      click: o.click,
      priority: o.priority,
      tags: o.tags,
    };
    return new Promise((resolve) => {
      setTimeout(() => {
        b.deliver(m, true);
        resolve();
      }, this.delayMs);
    });
  }

  subscribe(topics: string[], onMessage: (m: IncomingMessage) => void, onState?: (s: LinkState) => void): () => void {
    const b = getBus();
    const l: Listener = { topics: new Set(topics), onMessage };
    b.listeners.add(l);
    onState?.('open');
    return () => b.listeners.delete(l);
  }
}

/** Test helper: forget all loopback messages. */
export function resetLoopback(): void {
  bus?.channel?.close();
  bus = null;
}
