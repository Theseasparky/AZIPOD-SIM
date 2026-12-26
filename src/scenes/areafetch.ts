// Where each area's heavy data lives, and fetching it: the area pack (depths, land, charted bollards) and the
// chart. Fetched when an area is first opened and kept for offline use by the service worker. Main thread only
// (the workers get the pack posted to them), so the single-file build carries each pack once.
import { gunzip } from './pack';

// new URL(…, import.meta.url): an asset for Vite, a file for Node (the tests read the packs from disk)
const URLS: Record<string, { pack: string; chart: string }> = {
  miami: { pack: new URL('./miami/miami.azp', import.meta.url).href, chart: new URL('./miami/miami.azc', import.meta.url).href },
  lalb: { pack: new URL('./lalb/lalb.azp', import.meta.url).href, chart: new URL('./lalb/lalb.azc', import.meta.url).href },
  split: { pack: new URL('./split/split.azp', import.meta.url).href, chart: new URL('./split/split.azc', import.meta.url).href },
  ftl: { pack: new URL('./ftl/ftl.azp', import.meta.url).href, chart: new URL('./ftl/ftl.azc', import.meta.url).href },
  ijmuiden: { pack: new URL('./ijmuiden/ijmuiden.azp', import.meta.url).href, chart: new URL('./ijmuiden/ijmuiden.azc', import.meta.url).href },
};
/** The areas' data files (for "download for offline use"). */
export const AREA_FILES = Object.values(URLS).flatMap(u => [u.pack, u.chart]);

/** Read a pack or chart: fetch in the browser, the file itself under Node. fresh: past any cached copy. */
async function load(url: string, fresh = false): Promise<ArrayBuffer> {
  if (url.startsWith('file:')) {
    const fs = await import(/* @vite-ignore */ 'node:fs' as string) as { readFileSync(p: URL): Uint8Array };
    const b = fs.readFileSync(new URL(url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  }
  const r = await fetch(url, fresh ? { cache: 'reload' } : undefined); if (!r.ok) throw new Error(`${r.status} ${url}`);
  // (a server that packs it once more on the way gives that length: within a percent, as the file is packed already)
  const c = { got: 0, all: Number(r.headers.get('content-length')) || 0 };
  coming.set(url, c);
  if (!r.body) return r.arrayBuffer();
  const parts: Uint8Array[] = [], from = r.body.getReader();
  for (;;) { const { done, value } = await from.read(); if (done) break; parts.push(value); c.got += value.length; if (c.all) c.all = Math.max(c.all, c.got); }
  const out = new Uint8Array(c.got); let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  c.all = c.got;
  return out.buffer;
}
/** What has come of each file, and how long it is (0: the server does not say) [bytes]. */
const coming = new Map<string, { got: number; all: number }>();
/** How far an area's files are, once it is known how much there is to come. */
export function areaProgress(id: string): { got: number; all: number } | null {
  const c = Object.values(URLS[id] ?? {}).map(u => coming.get(u));
  return c.length && c.every(x => x?.all) ? { got: c.reduce((a, x) => a + x!.got, 0), all: c.reduce((a, x) => a + x!.all, 0) } : null;
}
/** Start fetching an area that is likely to be opened next. If it fails, opening it tries again, and says so. */
export function prefetchArea(id: string) { if (URLS[id]) for (const f of [fetchAreaPack, fetchAreaChart]) f(id).catch(() => {}); }
/** Forget the offline copy of a file (the service worker's area cache), so the next fetch goes to the network. */
async function forget(url: string) {
  if (typeof caches === 'undefined') return;
  try { for (const k of await caches.keys()) if (k.includes('area-data')) await (await caches.open(k)).delete(url); } catch { /* storage blocked */ }
}
/**
 * Fetch and read a file; if it cannot be read (a copy cut short when the connection dropped while it was being
 * saved for offline use is kept, and served, for good), forget the stored copy and fetch it again from the network.
 */
async function readFresh<T>(url: string, read: (b: ArrayBuffer) => Promise<T>): Promise<T> {
  try { return await read(await load(url)); } catch (first) {
    if (url.startsWith('file:')) throw first;
    console.warn('area data unreadable, fetching again:', url, first);
    await forget(url);
    return read(await load(url, true));
  }
}
const inflatePack = async (b: ArrayBuffer) => {
  const raw = await gunzip(b);
  const m = String.fromCharCode(...new Uint8Array(raw, 0, Math.min(4, raw.byteLength)));
  if (m !== 'AZP1') throw new Error(`not an area pack (${m || 'empty'}, ${b.byteLength} bytes)`);
  return raw;
};
const raw = new Map<string, Promise<ArrayBuffer>>();
/** The area pack, inflated (fetched once a session; the service worker keeps it for offline use). */
export function fetchAreaPack(id: string): Promise<ArrayBuffer> {
  let p = raw.get(id);
  if (!p) {
    p = readFresh(URLS[id].pack, inflatePack);
    raw.set(id, p); p.catch(() => raw.delete(id));
  }
  return p;
}
const charts = new Map<string, Promise<unknown>>();
export function fetchAreaChart(id: string): Promise<unknown> {
  let p = charts.get(id);
  if (!p) {
    p = readFresh(URLS[id].chart, async b => JSON.parse(new TextDecoder().decode(await gunzip(b))) as unknown);
    charts.set(id, p); p.catch(() => charts.delete(id));
  }
  return p;
}
