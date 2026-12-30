import { put, head, list, del } from '@vercel/blob';

const LIB = /^[A-Za-z0-9]{16,40}$/;
const BOOK = /^[A-Za-z0-9]{8,40}$/;
const FILE = /^[a-z0-9]{1,20}\.(jpg|json)$/;
const MAX = 4 * 1024 * 1024;
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

async function latestLib(lib) {
  const r = await list({ prefix: `lib/${lib}/`, limit: 1000 });
  const b = r.blobs.sort((a, c) => String(c.pathname).localeCompare(String(a.pathname)));
  return b;
}

export default {
  async fetch(req) {
    const u = new URL(req.url);
    const op = u.searchParams.get('op');
    const lib = u.searchParams.get('lib') || '';
    const id = u.searchParams.get('id') || '';
    try {
      if (op === 'book' && req.method === 'GET') {
        if (!BOOK.test(id)) return json({ error: 'bad id' }, 400);
        try { const h = await head(`book/${id}/content.json`); return json({ url: h.url }); }
        catch { return json({ error: 'not found' }, 404); }
      }
      if (!LIB.test(lib)) return json({ error: 'bad library' }, 400);
      if (op === 'lib' && req.method === 'GET') {
        const b = await latestLib(lib);
        if (!b.length) return json({ books: [] });
        const r = await fetch(b[0].url, { cache: 'no-store' });
        return json(await r.json());
      }
      if (op === 'lib' && req.method === 'POST') {
        const body = await req.text();
        if (body.length > MAX) return json({ error: 'too big' }, 413);
        const data = JSON.parse(body);
        if (!Array.isArray(data.books)) return json({ error: 'bad data' }, 400);
        const name = `lib/${lib}/${String(Date.now()).padStart(15, '0')}.json`;
        await put(name, JSON.stringify({ books: data.books.slice(0, 500) }), { access: 'public', contentType: 'application/json', allowOverwrite: true });
        const b = await latestLib(lib);
        const old = b.filter(x => x.pathname !== name).slice(1).map(x => x.url);
        if (old.length) await del(old);
        return json({ ok: true });
      }
      if (op === 'put' && req.method === 'POST') {
        const file = u.searchParams.get('file') || '';
        if (!BOOK.test(id) || !FILE.test(file)) return json({ error: 'bad path' }, 400);
        const buf = await req.arrayBuffer();
        if (buf.byteLength > MAX) return json({ error: 'too big' }, 413);
        const r = await put(`book/${id}/${file}`, buf, { access: 'public', allowOverwrite: true, contentType: file.endsWith('.jpg') ? 'image/jpeg' : 'application/json' });
        return json({ url: r.url });
      }
      if (op === 'del' && req.method === 'POST') {
        if (!BOOK.test(id)) return json({ error: 'bad id' }, 400);
        let cursor;
        do { const r = await list({ prefix: `book/${id}/`, cursor, limit: 1000 }); if (r.blobs.length) await del(r.blobs.map(b => b.url)); cursor = r.hasMore ? r.cursor : undefined; } while (cursor);
        return json({ ok: true });
      }
      return json({ error: 'unknown op' }, 400);
    } catch (e) {
      return json({ error: String(e && e.message || e) }, 500);
    }
  }
};
