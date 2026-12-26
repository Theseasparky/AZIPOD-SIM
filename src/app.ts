// Everything that makes the simulator behave like an installed app:
// offline service worker + update prompt, install button, iOS hint, first-run disclaimer, about panel.
import MODELS from './view3d/models/models.json';
import { registerSW } from 'virtual:pwa-register';
import { AREA_FILES } from './scenes/areafetch';
import { countVisit, setStats, statsOn, statsSite } from './stats';

const $ = (id: string) => document.getElementById(id)!;
const store = {
  get(k: string) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};

let toastTimer = 0;
/** The message goes under the row of buttons, and under whatever card or alert stands there; beside the card where that would put
    it over the middle of the chart, where she is; and over the card where there is no room beside it. An alert it never covers.
    Ten times a second while it is up. */
export function placeToast() {
  const t = $('toast'); if (t.hidden) return;
  const box = (e: Element) => e.getBoundingClientRect(), seen = (l: Element[]) => l.map(box).filter(r => r.height).sort((a, b) => a.top - b.top);
  const cards = seen(['goal', 'end', 'edit-bar', 'start-bar'].map($)), alerts = seen([...document.querySelectorAll('#alerts-shown > *')]);
  t.classList.toggle('other', !$('goal').hidden || !$('end').hidden); t.style.removeProperty('--toastL');
  let r = box(t); const chips = box(document.querySelector('.mapbtns')!).bottom, middle = (chips + box(document.querySelector('.tray')!).top) / 2;
  // from the top down: only what follows on from there; a bar along the bottom of a phone is not in the way
  const under = (l: DOMRect[]) => l.sort((a, b) => a.top - b.top).reduce((top, c) => (c.left < r.right && c.right > r.left && c.top < top + r.height + 12 ? Math.max(top, c.bottom) : top), chips);
  let top = under([...cards, ...alerts]);
  if (cards.length && top > under(alerts) && top + r.height > middle - 30) {
    const right = Math.max(...cards.map(c => c.right)) + 10;
    if (innerWidth - right > 360) { t.style.setProperty('--toastL', `${right}px`); r = box(t); }
    top = under(alerts);
  }
  t.style.setProperty('--toastT', `${top}px`);
}
/** `closed` runs when the user takes the message away with its × (not when it goes by itself). */
export function toast(text: string, action?: { label: string; run: () => void }, ms = 6000, closed?: () => void, second?: { label: string; run: () => void }) {
  $('toast-text').textContent = text;
  for (const [id, a] of [['toast-act', action], ['toast-act2', second]] as const) {
    const b = $(id); b.hidden = !a;
    if (a) { b.textContent = a.label; b.onclick = () => { $('toast').hidden = true; a.run(); }; }
  }
  $('toast-x').onclick = () => { $('toast').hidden = true; closed?.(); };
  $('toast').hidden = false; delete $('toast').dataset.on; placeToast();
  clearTimeout(toastTimer);
  // behind the menu or another dialog nobody can read it: its time begins when that has closed
  const gone = () => { if (document.querySelector('dialog[open]')) toastTimer = window.setTimeout(gone, ms); else $('toast').hidden = true; };
  if (ms > 0) toastTimer = window.setTimeout(gone, ms);
}
let sayTimer = 0;
/** What came of something done in the menu: said there while it is open, else as a message over the chart. */
export function answer(text: string, ms = 6000) {
  if (!($('sheet') as HTMLDialogElement).open) return toast(text, undefined, ms);
  $('menu-say').textContent = text; clearTimeout(sayTimer);
  if (ms > 0) sayTimer = window.setTimeout(() => ($('menu-say').textContent = ''), ms);
}
export const answered = () => { clearTimeout(sayTimer); $('menu-say').textContent = ''; };

const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;

/** Whether the site has a newer version than this page: the parts of this one that were not loaded yet are then gone from it. */
export async function outdated(): Promise<boolean> {
  const own = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src.split('/').pop();
  if (!own || !navigator.onLine) return false;
  try { const r = await fetch(location.pathname, { cache: 'no-store' }); return r.ok && !(await r.text()).includes(own); } catch { return false; }
}
/** Part of the app did not come: say so, or offer the new version where that is why. */
export async function notLoaded(text: string) {
  if (await outdated()) toast('SHIPSHAPE has been updated since this page was opened. Reload to go on with the new version.', { label: 'Reload', run: () => location.reload() }, 0);
  else toast(text);
}
/** On the first visit the chart and the models come before the service worker is there to keep them. Passed through it
 *  once more (out of the browser's own cache) they open without a connection the next time. */
function keepWhatCame() {
  const seen = new Set<string>();
  new PerformanceObserver(async l => {
    for (const { name } of l.getEntries()) {
      if (!/\.(azp|azc|scn|glb)$/.test(name) || seen.has(name)) continue;
      seen.add(name);
      try { if (!await caches.match(name)) await (await fetch(name)).arrayBuffer(); } catch { /* kept when it is next opened */ }
    }
  }).observe({ type: 'resource', buffered: true });
}

export function initApp() {

  if (__PWA__ && 'serviceWorker' in navigator && location.protocol !== 'file:') {
    const update = registerSW({
      onNeedRefresh() { toast('A new version is ready.', { label: 'Reload', run: () => update(true) }, 0); },
      onOfflineReady() { toast('Saved for offline use. It now works without internet.'); },
    });
    // a new version takes over by itself (skipWaiting); say so, and reload only when the player chooses
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController) toast('SHIPSHAPE has been updated.', { label: 'Reload', run: () => location.reload() }, 0);
      else keepWhatCame();
    });
  }

  // Chrome / Edge / Android: real install button
  let deferred: (Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> }) | null = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e as typeof deferred; $('b-install').hidden = false; });
  $('b-install').onclick = async () => {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice;
    deferred = null; $('b-install').hidden = true;
  };
  addEventListener('appinstalled', () => { $('b-install').hidden = true; toast('Installed. Open SHIPSHAPE from your home screen or app list.'); });
  renderAbout();
}

/** What waits until the welcome is answered: the visit count, and the install hint. */
export function afterWelcome() {
  countVisit(__APP_VERSION__, standalone);
  // iPhone / iPad have no install prompt: tell people how, once
  if (__PWA__ && isIOS && !standalone && store.get('azb-ios-hint') !== '1') {
    const seen = () => store.set('azb-ios-hint', '1');
    // it waits for the menu and the card with the goal to close, and for any other message to go
    const hint = () => {
      if (!$('sheet').hidden || !$('toast').hidden || !$('goal').hidden) { setTimeout(hint, 1000); return; }
      toast('Install: tap Share, then “Add to Home Screen”.', { label: 'OK', run: seen }, 7000, seen);
      $('toast').dataset.on = 'chart';                     // and it is not seen over the menu
    };
    setTimeout(hint, 1500);
  }
}

/** The languages of the reading pages, each by its own name (as in scripts/i18n). */
const READING = [['en', 'English'], ['es', 'Español'], ['hr', 'Hrvatski'], ['fr', 'Français'], ['it', 'Italiano'], ['pt', 'Português'], ['de', 'Deutsch'], ['nl', 'Nederlands']];
function renderAbout() {
  const repo = __REPO_URL__;
  const how = isIOS
    ? 'On iPhone or iPad: open this page in Safari, tap Share, then “Add to Home Screen”.'
    : 'In Chrome or Edge (Android, Windows, macOS, Linux, ChromeOS): tap INSTALL in the button row, or use the install icon in the address bar.';
  $('install').innerHTML = `
    <p><b>Install.</b> ${how} Once installed it opens in its own window and keeps working with no connection.${standalone ? ' <b>This copy is installed.</b>' : ''}</p>
    <p><b>No install at all.</b> <a href="shipshape-offline.html" download>Download the offline copy</a>: one HTML file, about 11 MB, that opens in any browser with no internet, the real-chart areas included. Handy for laptops on board.</p>
    ${__PWA__ ? `<p><b>Offline areas.</b> The real-chart areas (PortMiami, Los Angeles and Long Beach, IJmuiden and the Noordzeekanaal, Split) download the first time you open them and stay for offline use. <button class="cb" id="b-areas">DOWNLOAD ALL AREAS NOW</button> <span id="areas-state"></span></p>` : ''}`;
  $('privacy').innerHTML = `
    ${__PWA__ && statsSite() ? `<p><b>Anonymous usage counts.</b> <label class="chk"><input type="checkbox" id="s-stats"${statsOn() ? ' checked' : ''} /> Count this device's visits</label> The author sees totals only: how many visits, which ships and places are opened, and roughly how often people come back. No cookie, no identifier, no position and nothing you type is sent; your browser's Do Not Track setting is respected.</p>` : '<p><b>Anonymous usage counts.</b> This copy counts no visits.</p>'}
    <p><b>Kept on this device.</b> Your settings, own starts, berth edits, ship fenders and the tips you have seen stay in this browser. They are not sent anywhere.</p>`;
  // the copy in one file has no reading pages beside it: it points to the site's
  const base = __PWA__ ? '' : document.querySelector<HTMLLinkElement>('link[rel=canonical]')?.href ?? '', to = (path: string, text: string, lang = '') => `<a href="${base}${path}"${lang && ` lang="${lang}" hreflang="${lang}"`}>${text}</a>`;
  $('languages').innerHTML = `
    <p>The simulator speaks English. These pages introduce it in your language: ${READING.map(([c, n]) => to(c === 'en' ? 'about/' : c + '/', n, c)).join(' · ')}.</p>
    <p><b>Read more.</b> ${to('about/', 'About')} · ${to('ships/', 'Fleet')} · ${to('places/', 'Places')} · ${to('skills/', 'Skills')} · ${to('learn/', 'Training guide')} · ${to('faq/', 'FAQ')}. Plain pages that work with screen readers and print well.</p>`;
  $('credits').innerHTML = `<p><b>Data</b> Charts: NOAA ENC, Miami and Los Angeles/Long Beach (public domain); Rijkswaterstaat inland ENC, 1 m bathymetry and PDOK buoys and beacons, IJmuiden and the Noordzeekanaal (CC0); open-sea depths off IJmuiden: <a href="https://emodnet.ec.europa.eu/en/bathymetry" target="_blank" rel="noopener">EMODnet Bathymetry</a> DTM (CC BY 4.0). Simplified and gridded for the simulator, not for navigation. Buildings and roads © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>, ODbL. Ship models: 1:300 cruise ship hobby model (3D Warehouse / iconic3dmodels); the other ships from Sketchfab under CC BY 4.0: ${Object.values(MODELS).filter(m => m.credit.license !== 'supplied').map(m => `“<a href="${m.credit.url}" target="_blank" rel="noopener">${m.credit.title}</a>” by ${m.credit.author}`).join(', ')}; ${Object.values(MODELS).filter(m => m.credit.license === 'supplied').map(m => `“${m.credit.title}” supplied by ${m.credit.author}`).join(', ')}.</p>`;
  $('about').innerHTML = `
    <p><b>Feedback.</b> Report a problem or suggest a scenario on <a href="${repo}/issues" target="_blank" rel="noopener">GitHub</a>.</p>
    <p><b>Version</b> ${__APP_VERSION__} · build ${__BUILD__}${__PWA__ ? '' : ' · offline single-file copy'}.</p>
    <p class="note">Training simulator, not for navigation. Ship data are fictional; the validation hull follows a published model-test programme.</p>`;
  const st = document.getElementById('s-stats') as HTMLInputElement | null;
  if (st) st.onchange = () => setStats(st.checked);
  const dl = document.getElementById('b-areas') as HTMLButtonElement | null;
  if (dl) dl.onclick = async () => {
    // fetching them is enough: the service worker keeps area data once it has passed through
    dl.disabled = true; const st = $('areas-state'); let done = 0;
    try {
      for (const u of AREA_FILES) { const r = await fetch(u); if (!r.ok) throw new Error(String(r.status)); await r.arrayBuffer(); st.textContent = `${++done} of ${AREA_FILES.length}`; }
      st.textContent = 'All areas are kept for offline use.';
    } catch { st.textContent = 'Could not download them all: try again when you have a connection.'; dl.disabled = false; }
  };
}

/** Nothing is saved any more: the page is about to be loaded again. */
let forgotten = false;
/** Forget everything kept on this device (settings, own starts, berth edits, ship fenders, tips seen), except that the first-run card was read. */
export function forgetAll() {
  forgotten = true;
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith('azb-') && k !== 'azb-gate' && k !== 'azb-met') localStorage.removeItem(k);
  } catch { /* storage blocked: nothing is kept anyway */ }
}
export const forget = (key: string) => { try { localStorage.removeItem(key); } catch { /* storage blocked */ } };

/** Remember display and predictor choices between sessions. What was saved is only as good as whatever wrote it:
 *  `apply` gets a plain object (or is not called), and checks each value itself. */
export function persist(key: string, snapshot: () => object, apply: (v: Record<string, unknown>) => void) {
  const raw = store.get(key);
  if (raw) {
    try { const v: unknown = JSON.parse(raw); if (typeof v === 'object' && v !== null && !Array.isArray(v)) apply(v as Record<string, unknown>); }
    catch (err) { console.warn(`${key} could not be read:`, err); }
  }
  let last = '';
  const save = () => { if (forgotten) return; const s = JSON.stringify(snapshot()); if (s !== last) { last = s; store.set(key, s); } };
  setInterval(save, 2000);
  addEventListener('pagehide', save); document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });   // and what was changed just before leaving
}
