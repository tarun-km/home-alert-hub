// A tiny in-memory server that speaks the part of the ntfy protocol this app uses. For tests only:
// for a real home server use ntfy itself (https://docs.ntfy.sh/install/).
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';

export function startMiniNtfy(port = 0, host = '0.0.0.0') {
  const messages = [];
  const refused = [];
  const streams = new Set();
  const publish = (topic, m) => {
    const msg = { id: randomBytes(6).toString('hex'), time: Math.floor(Date.now() / 1000), event: 'message', topic, ...m };
    messages.push(msg);
    for (const s of streams) if (s.topics.has(topic)) s.res.write(`data: ${JSON.stringify(msg)}\n\n`);
    return msg;
  };
  const since = (value) => {
    const at = messages.findIndex((m) => m.id === value);
    if (at >= 0) return messages.slice(at + 1);
    const n = /^(\d+)([sm])$/.exec(value ?? '');
    const from = n ? Date.now() / 1000 - Number(n[1]) * (n[2] === 'm' ? 60 : 1) : 0;
    return messages.filter((m) => m.time >= from);
  };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', '*');
    if (req.method === 'OPTIONS') return res.end();
    const [topics = '', kind] = url.pathname.slice(1).split('/');
    if (req.method === 'POST' || req.method === 'PUT') {
      // The public ntfy.sh server refuses messages published by web pages. Do the same, so a
      // change that sends alerts from the web layer again fails here first.
      if (req.headers.origin) {
        refused.push(req.headers.origin);
        res.statusCode = 403;
        res.removeHeader('Access-Control-Allow-Origin');
        return res.end('{"code":40399,"http":403,"error":"blocked"}');
      }
      let body = '';
      for await (const c of req) body += c;
      const { topic, ...m } = topics ? { topic: topics, message: body } : JSON.parse(body);
      return res.end(JSON.stringify(publish(topic, m)));
    }
    const wanted = new Set(topics.split(','));
    const history = since(url.searchParams.get('since')).filter((m) => wanted.has(m.topic));
    if (kind === 'sse') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
      res.write('event: open\ndata: {}\n\n');
      history.forEach((m) => res.write(`data: ${JSON.stringify(m)}\n\n`));
      const s = { topics: wanted, res };
      streams.add(s);
      req.on('close', () => streams.delete(s));
      return;
    }
    if (kind === 'json') return res.end(history.map((m) => JSON.stringify(m)).join('\n') + '\n');
    res.statusCode = 404;
    res.end('{}');
  });
  return new Promise((ok) => server.listen(port, host, () => ok({ port: server.address().port, messages, refused, close: () => (server.closeAllConnections(), server.close()) })));
}
