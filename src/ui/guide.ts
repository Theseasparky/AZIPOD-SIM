// The training guide's screen: the COACH panel, the menu section and the Reference list. The content and
// the coach are in src/guide; this file only shows them, and does nothing at all while the guide is off.
import { S } from './state';
import { syncPanels } from './panels';
import { tabRow } from './tabs';
import { SCENARIOS } from '../scenarios';
import { SHIP, SHIPS } from '../physics/ship';
import { answer, toast } from '../app';
import { joyLimits } from '../physics/allocation';
import type { JoyInput } from '../physics/allocation';
import { thrusterEff } from '../physics/sim';
import { KN } from '../physics/consts';
import { CONTENT } from '../guide/content';
import { Coach } from '../guide/coach';
import { guideCtx } from '../guide/context';
import type { Ctx } from '../guide/context';
import { ExRun, overall } from '../guide/exercises';
import { appliesTo, familyOf, hasNeeds } from '../guide/families';
import { Runner } from '../guide/procedures';
import { RULES } from '../guide/rules';
import { SRC } from '../guide/sources';
import { fill } from '../guide/tokens';
import { dockingStick, ghostFromStick, tugOrders } from '../guide/vectors';
import type { Card, Claim, Conf, Exercise, Fam, Level, Procedure, Row, Verdict } from '../guide/types';

const $ = (id: string) => document.getElementById(id)!;
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

const FAM_NAME: Record<Fam, string> = {
  pod: 'Azipod ships', asd: 'ASD tugs', rotor: 'Rotor tugs', vsp: 'Voith tractor tugs',
  twostroke: 'Two-stroke telegraph ships', cpp: 'Pitch-lever and twin-screw ships', jet: 'Waterjet ships', dp: 'DP vessels',
};
const CONF: Record<Conf, string> = { measured: 'MEASURED', published: 'PUBLISHED', rule: 'RULE OF THUMB', derived: 'THIS MODEL' };
const CONF_TIP: Record<Conf, string> = {
  measured: 'Published trial or model-test data', published: 'A standard, manual, port rule, report or guidance',
  rule: 'A cited rule of thumb', derived: 'What this simulator\'s own model does',
};

const coach = new Coach(CONTENT.cards, RULES);

type Tab = 'hints' | 'drills' | 'debrief';
type Session = { kind: 'proc'; runner: Runner; proc: Procedure } | { kind: 'ex'; run: ExRun; ex: Exercise };
/** What a finished drill or exercise measured, kept until the page is left. */
interface Result { run: number; kind: Session['kind']; it: Procedure | Exercise; ship: string; at: string; tail: string; rows: Row[] }
const KEEP = 6;
const results: Result[] = [];
let tab: Tab = 'hints';
let intro = false;                                                    // what the guide is, shown the first time in place of a hint
let session: Session | null = null;                                   // a drill or an exercise under way, or over and not closed yet
let lastCtx: Ctx | null = null;
let shown = { at: '', body: '', btns: '' };                           // what the panel shows now, so it is only redrawn when it changes
let mark = (_tab: Tab, _pane: HTMLElement) => {};                     // sets which tab is open
let deferred = false;         // a tip is waiting for another panel to close
let byTip = false;            // the open panel was opened by a tip, and closes with it
let lastT = NaN;
let stickS: JoyInput = { x: 0, y: 0, r: 0 }, haveStick = false;       // the docking stick, smoothed so the outlines don't jitter
let needIndep = false;                                                // a suggestion is waiting for INDEP mode
let hooks: { placePanels(): void; closeOthers(): void; openMenu(): void; startExercise(ex: Exercise): Promise<void>; runNo(): number; canSee(t: number): boolean; see(at: { t: number; what: string; back(): void }): void } =
  { placePanels() {}, closeOthers() {}, openMenu() {}, startExercise: async () => {}, runNo: () => 0, canSee: () => false, see() {} };

// ---------------------------------------------------------------- text
function claimHtml(c: Claim) {
  const src = c.src.map(id => {
    const s = SRC[id];
    return s?.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener" title="${esc(s.cite)}">${esc(s.short)}</a>` : `<span title="${esc(s?.cite ?? id)}">${esc(s?.short ?? id)}</span>`;
  }).join(', ');
  return `<li><span class="gc ${c.conf}" title="${CONF_TIP[c.conf]}">${CONF[c.conf]}</span>${esc(fill(c.text, SHIP))}${src ? ` <span class="gsrc">${src}</span>` : ''}</li>`;
}
const claimsHtml = (cs: Claim[]) => (cs.length ? `<h4>Real world</h4><ul>${cs.map(claimHtml).join('')}</ul>` : '');
/** The part of a card the Explain level adds: why, what the real world says, and how the model does it. */
function explainHtml(k: Card | Procedure) {
  const parts: string[] = [];
  if ('why' in k && k.why) parts.push(`<p>${esc(fill(k.why, SHIP))}</p>`);
  parts.push(claimsHtml(k.real));
  if (k.sim) parts.push(`<h4>In SHIPSHAPE</h4><p>${esc(fill(k.sim, SHIP))}</p>`);
  return `<div class="coach-more">${parts.join('')}</div>`;
}
const draftChip = (k: { review: string }) => (k.review === 'draft' ? '<span class="gc draft" title="Not yet reviewed">DRAFT</span>' : '');
/** Nothing in the guide has been read by the reviewer yet. */
const UNREAD = [...CONTENT.cards, ...CONTENT.procedures, ...CONTENT.exercises].every(k => k.review === 'draft');
const titled = (k: { title: string; review: string }, tail = '') => `<p class="coach-title">${esc(k.title)}${tail}${draftChip(k)}</p>`;
function cardHtml(k: Card, level: Level, title = true) {
  return `${title ? titled(k) : ''}<p class="coach-brief">${esc(fill(k.brief, SHIP))}</p>${level === 'explain' ? explainHtml(k) : ''}`;
}
const verdictChip = (v: Verdict) => `<span class="gc v-${v === 'OK' ? 'ok' : v === 'borderline' ? 'edge' : 'over'}">${v}</span>`;
const overallHtml = (rows: Row[]) => { const v = overall(rows); return v ? `<p class="coach-overall">Overall: ${verdictChip(v)}</p>` : ''; };
/** `see`: which moments can be looked at again; their lines get a button. */
const rowsHtml = (rows: Row[], see: (t: number) => boolean = () => false) => `<div class="coach-rows">${rows.map(r =>
  `<div class="coach-row2"><span class="k">${esc(r.label)}</span><b>${esc(r.you)}${r.verdict ? ` ${verdictChip(r.verdict)}` : ''}</b>${r.at !== undefined && see(r.at) ? `<button class="see" data-see="${r.at}" data-what="${esc(`${r.label}: ${r.you}`)}" aria-label="See it: ${esc(r.label.toLowerCase())}">See it</button>` : ''}${r.ref ? `<span class="ref">${esc(r.ref)}</span>` : ''}</div>`).join('')}</div>`;

// ---------------------------------------------------------------- the panel
const otherPanelOpen = () => !!document.querySelector('.panel:not([hidden]):not(#p-coach)');
const panelOpen = () => !$('p-coach').hidden;
const btn = (a: string, label: string, off = false, says = '') => `<button class="cb" data-a="${a}"${off ? ' disabled' : ''}${says ? ` aria-label="${esc(says)}"` : ''}>${label}</button>`;

const over = () => !!session && (session.kind === 'proc' ? session.runner.finished : session.run.finished);
const running = () => !!session && !over();
const more = () => btn('more', S.guide.level === 'explain' ? 'LESS' : 'MORE');
const note = (t: string) => `<p class="hint">${t}</p>`;
interface Pane { at: string; body: string; btns: string }

function hintsPane(): Pane {
  const g = S.guide, k = coach.current;
  if (k) return { at: 'tip:' + k.id, body: cardHtml(k, g.level), btns: more() + btn('ok', 'GOT IT') };
  if (intro) {
    return {
      at: 'intro', btns: btn('intro', 'GOT IT'),
      body: '<p class="coach-title">Training guide</p><p class="coach-brief">Tips, steps and suggestions built on published sources. Each says whether it is measured data, published guidance or what this simulator\'s model does. There is no single global standard for handling podded or azimuthing propulsion: your ship\'s manual and your company\'s procedures come first.</p>',
    };
  }
  const n = CONTENT.cards.filter(c => appliesTo(c, SHIP)).length;
  const why = running() ? `No tips while ${session!.kind === 'proc' ? 'a drill' : 'an exercise'} is running.` : g.tips ? 'A tip appears here when the situation calls for one.' : 'Tips are off: turn them on in the menu.';
  return {
    at: 'idle', btns: btn('ref', 'REFERENCE'),
    body: `<p class="coach-title">Nothing to suggest right now</p><p class="coach-brief">${why}${n ? ` The reference has ${n} card${n > 1 ? 's' : ''} for ${esc(FAM_NAME[familyOf(SHIP)].toLowerCase())}.` : ''}${needIndep ? ' Pod suggestions show in INDEP mode: tap LINKED to change.' : ''}</p>`,
  };
}

/** The drills she can do where she is, and the exercises for a ship like her. */
function listPane(): Pane {
  if (!S.guide.steps) return { at: 'list', body: '<p class="coach-title">Steps are off</p>' + note('Turn them on in the menu to start drills and exercises.'), btns: btn('ref', 'OPEN THE MENU') };
  const c = lastCtx, sog = c?.sog ?? 0;
  const procs = CONTENT.procedures.filter(p => appliesTo(p, SHIP) && !!c && hasNeeds(p, c)), exs = CONTENT.exercises.filter(e => appliesTo(e, SHIP));
  const row = (k: Procedure | Exercise, a: string, small = '', off = false) => `<div class="coach-list"><span>${esc(k.title)}${draftChip(k)}${small ? `<small>${esc(small)}</small>` : ''}</span>${btn(a, 'START', off, `Start: ${k.title}`)}</div>`;
  const drill = (p: Procedure) => { const slow = !!p.minKn && sog < p.minKn * KN; return row(p, 'p:' + p.id, slow ? `Needs ${p.minKn} kn or more` : '', slow); };
  const part = (h: string, rows: string[]) => (rows.length ? `<h4 class="coach-h">${h}</h4>${rows.join('')}` : '');
  return {
    at: 'list', btns: '',
    body: part('Getting started', procs.filter(p => p.track === 'start').map(drill)) + part('Drills', procs.filter(p => p.track !== 'start').map(drill))
      + part('Exercises: each opens its own place and ship', exs.map(e => row(e, 'e:' + e.id, `${placeOf(e)}, ${SHIPS[e.ship].name}`))),
  };
}
const placeOf = (e: Exercise) => SCENARIOS.find(s => s.id === e.scenario)?.name ?? e.scenario;

function procPane({ runner: r, proc: p }: Extract<Session, { kind: 'proc' }>): Pane {
  const g = S.guide, i = r.index;
  const list = g.level === 'explain'
    ? `<ol class="coach-steps">${p.steps.map((st, k) => `<li class="ds-${r.states[k]}">${esc(fill(st.text, SHIP))}</li>`).join('')}</ol>${explainHtml(p)}` : '';
  return {
    at: `${p.id}:${i}`,
    body: `${titled(p)}<p class="coach-n">Step ${i + 1} of ${p.steps.length}</p><p class="coach-brief">${esc(fill(r.current!.text, SHIP))}</p>${list}`,
    btns: btn('next', r.current!.check === 'ack' ? 'NEXT' : 'SKIP') + btn('stop', 'STOP') + more(),
  };
}
const mm = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
function exPane({ run, ex }: Extract<Session, { kind: 'ex' }>): Pane {
  return {
    at: ex.id,
    body: `${titled(ex)}<ul class="coach-obj">${ex.objectives.map(o => `<li>${esc(fill(o, SHIP))}</li>`).join('')}</ul>`
      + note(run.started ? `Measuring: ${mm(run.elapsed)}` : 'Measuring starts with your first order.') + (run.started && lastCtx ? rowsHtml(run.rows(lastCtx)) : ''),
    btns: btn('finish', 'FINISH') + btn('stop', 'STOP'),
  };
}

const headOf = (r: Result) => `${r.kind === 'proc' ? 'Drill' : 'Exercise'}, ${r.ship}, ${r.at}`;
function debriefPane(): Pane {
  const [now, ...old] = results;
  if (!now) return { at: 'none', body: '<p class="coach-title">Nothing to debrief yet</p><p class="coach-brief">When a drill or an exercise is over, its figures stay here until you leave the page.</p>', btns: '' };
  const ex = now.kind === 'ex', again = ex || appliesTo(now.it, SHIP) && !!lastCtx && hasNeeds(now.it as Procedure, lastCtx);
  return {
    at: `${results.length}:${now.it.id}`,
    body: `${titled(now.it, now.tail)}${note(esc(headOf(now)))}${overallHtml(now.rows)}${rowsHtml(now.rows, t => now.run === hooks.runNo() && hooks.canSee(t))}`
      + (ex ? note('Judged against the limit each line names: a published figure, or this model\'s own. Lines without one only report.') : '')
      + (S.guide.level === 'explain' ? `<div class="coach-more">${claimsHtml(now.it.real)}</div>` : '')
      + (old.length ? `<h4 class="coach-h">Earlier</h4><div class="gref-list">${old.map(r => `<details><summary>${esc(r.it.title)}<small>${esc(headOf(r))}</small></summary>${overallHtml(r.rows)}${rowsHtml(r.rows)}</details>`).join('')}</div>` : ''),
    btns: btn('again', 'AGAIN', !again || running()) + btn('close', 'CLOSE') + (now.it.real.length ? more() : ''),
  };
}

/** The scorecard of a run, as a debrief is set out. */
export const scoreHtml = (rows: Row[], see: (t: number) => boolean) => overallHtml(rows) + rowsHtml(rows, see) + note('Judged against the limit each line names, this simulator\'s own. Lines without one only report.');

function render(force = false) {
  const body = $('coach-body'), btns = $('coach-btns'), panel = $('p-coach');
  const p = tab === 'hints' ? hintsPane() : tab === 'debrief' ? debriefPane() : running() ? (session!.kind === 'proc' ? procPane(session as never) : exPane(session as never)) : listPane();
  const waiting = tab !== 'hints' && !!coach.current;                     // a tip came while another tab was open
  $('ct-hints').textContent = waiting ? 'Hints (1)' : 'Hints';
  p.at = `${tab}|${p.at}`;
  mark(tab, $('coach-pane'));
  panel.classList.toggle('explain', S.guide.level === 'explain');
  body.setAttribute('aria-live', exerciseRunning() ? 'off' : 'polite');       // a running clock is not read out
  if (force || p.btns !== shown.btns) { const had = document.activeElement?.closest('#coach-btns') && (document.activeElement as HTMLElement).dataset.a; btns.innerHTML = p.btns; btns.hidden = !p.btns; if (had) btns.querySelector<HTMLElement>(`[data-a="${had}"]:not(:disabled)`)?.focus(); }
  if (force || p.body !== shown.body) body.innerHTML = p.body;
  if (force || p.at !== shown.at) panel.scrollTop = 0;                     // a new view starts at its top, not where the last one was scrolled to
  shown = p;
}
function show(t: Tab) { tab = t; render(); hooks.placePanels(); }
function openPanel(t: Tab, tip = false) {
  hooks.closeOthers();
  if (S.rt) lastCtx = guideCtx(S.rt, S.berth.target, S.quay);
  tab = t; byTip = tip;
  render(true);
  $('p-coach').hidden = false;
  hooks.placePanels(); syncPanels();
}
function closePanel() {
  $('p-coach').hidden = true; byTip = false; deferred = false; intro = false; syncPanels();
}
/** An exercise is being run or debriefed. */
export const exerciseOn = () => session?.kind === 'ex';
/** An exercise is measuring: she may not be put back in the middle of it. */
export const exerciseRunning = () => session?.kind === 'ex' && !session.run.finished;
/** The moments an exercise, or its debrief, speaks of: the tape keeps them. */
export const exerciseMarks = (): number[] => (session?.kind === 'ex' && !session.run.finished ? lastCtx ? session.run.rows(lastCtx) : [] : results[0]?.run === hooks.runNo() ? results[0].rows : []).flatMap(r => r.at ?? []);
/** For 30 s after an exercise is over: when its measuring began; else null. */
export const exerciseOver = (t: number) => { if (session?.kind !== 'ex' || !session.run.finished) return null; const r = session.run; return t >= r.endedAt && t - r.endedAt < 30 ? r.beganAt : null; };

/** A drill or an exercise is over: its figures go to Debrief, and the panel shows them. */
function finish(s: Session) {
  const it = s.kind === 'proc' ? s.proc : s.ex, rows = s.kind === 'proc' ? s.runner.rows(SHIP.L) : lastCtx ? s.run.rows(lastCtx) : [];
  let tail = '';
  if (s.kind === 'proc') { const n = s.runner.states.length, did = s.runner.states.filter(x => x === 'done').length; tail = did === n ? ': done' : `: ${did} of ${n} steps done`; }
  else if (s.run.timedOut) tail = ': time ran out';
  results.unshift({ run: hooks.runNo(), kind: s.kind, it, rows, tail, ship: SHIP.name, at: S.sc.name });
  results.length = Math.min(results.length, KEEP);
  if (otherPanelOpen()) toast(`${it.title}: over. The figures are in COACH, under Debrief.`);
  else openPanel('debrief');
}

function startProc(id: string) {
  const p = CONTENT.procedures.find(x => x.id === id), rt = S.rt;
  if (!p || !rt) return;
  const c = guideCtx(rt, S.berth.target, S.quay); lastCtx = c;
  session = { kind: 'proc', proc: p, runner: new Runner(p, c) };
  coach.dismiss(); openPanel('drills');
}
async function startEx(id: string) {
  const ex = CONTENT.exercises.find(x => x.id === id);
  if (!ex) return;
  await hooks.startExercise(ex);                                      // loads her scenario and ship: this resets the guide
  const rt = S.rt, c = guideCtx(rt, S.berth.target, S.quay); lastCtx = c;
  session = { kind: 'ex', ex, run: new ExRun(ex, c) };
  coach.dismiss(); openPanel('drills');
}

function onButton(a: string) {
  const g = S.guide;
  if (a === 'more') { g.level = g.level === 'explain' ? 'brief' : 'explain'; byTip = false; syncMenu(); render(); hooks.placePanels(); }
  else if (a === 'ok') {
    const k = coach.current, tip = byTip;
    if (k) g.seen.add(k.id);
    coach.dismiss(); syncMenu();
    if (tip) closePanel(); else render();
  } else if (a === 'intro') { g.seen.add('intro'); intro = false; syncMenu(); show(coach.current || !g.steps ? 'hints' : 'drills'); }
  else if (a === 'ref') { hooks.openMenu(); const d = $('sec-guide') as HTMLDetailsElement; d.open = true; d.scrollIntoView({ block: 'start' }); }
  else if (a.startsWith('p:')) startProc(a.slice(2));
  else if (a.startsWith('e:')) void startEx(a.slice(2));
  else if (a === 'next' && session?.kind === 'proc') { const r = session.runner; if (r.current?.check === 'ack') r.ack(); else r.skip(); if (r.finished) finish(session); else render(); }
  else if (a === 'stop') { session = null; render(); }
  else if (a === 'close') { if (over()) session = null; closePanel(); }
  else if (a === 'finish' && session?.kind === 'ex') { session.run.finished = true; finish(session); }
  else if (a === 'again' && results.length) { const r = results[0]; session = null; onButton((r.kind === 'proc' ? 'p:' : 'e:') + r.it.id); }
}

// ---------------------------------------------------------------- the menu
function syncMenu() {
  const g = S.guide;
  ($('g-on') as HTMLInputElement).checked = g.on;
  for (const [id, v] of [['g-tips', g.tips], ['g-steps', g.steps], ['g-vec', g.vectors]] as [string, boolean][]) {
    const el = $(id) as HTMLInputElement; el.checked = v; el.disabled = !g.on;
  }
  $('g-off').hidden = g.on;                                             // why the rest cannot be changed
  $('seg-glevel').querySelectorAll('button').forEach(b => { (b as HTMLButtonElement).disabled = !g.on; b.setAttribute('aria-pressed', String(b.dataset.v === g.level)); });
  ($('g-forget') as HTMLButtonElement).disabled = !g.on || g.seen.size === 0;
}

/** Reference: every card, drill and exercise that speaks to the ship in use, open for reading at the Explain level. */
export function renderReference() {
  const el = $('guide-ref');
  if (!S.guide.on) { el.innerHTML = ''; return; }
  const fam = familyOf(SHIP), cards = CONTENT.cards.filter(k => appliesTo(k, SHIP));
  const procs = CONTENT.procedures.filter(p => appliesTo(p, SHIP)), exs = CONTENT.exercises.filter(e => appliesTo(e, SHIP));
  const drill = (p: Procedure) => `<details><summary>${esc(p.title)} · drill${draftChip(p)}</summary><p class="coach-brief">${esc(fill(p.brief, SHIP))}</p><ol class="coach-steps">${p.steps.map(st => `<li>${esc(fill(st.text, SHIP))}</li>`).join('')}</ol>${explainHtml(p)}<p class="hint">Start it from COACH.</p></details>`;
  const exercise = (e: Exercise) => `<details><summary>${esc(e.title)} · exercise${draftChip(e)}</summary><p class="coach-brief">${esc(fill(e.brief, SHIP))}</p><ul class="coach-obj">${e.objectives.map(o => `<li>${esc(fill(o, SHIP))}</li>`).join('')}</ul>${claimsHtml(e.real)}<p class="hint">Start it from COACH.</p></details>`;
  el.innerHTML = `<h3 class="gref-h">Reference: ${esc(FAM_NAME[fam])}, ${esc(SHIP.name)}</h3>`
    + (cards.length ? cards.map(k => `<details><summary>${esc(k.title)}${draftChip(k)}</summary>${cardHtml(k, 'explain', false)}</details>`).join('')
      : '<p class="note">No reference cards for this ship yet.</p>')
    + procs.map(drill).join('') + exs.map(exercise).join('');
}

/** Show or hide everything the guide adds, to match the settings. */
export function syncGuide() {
  const g = S.guide;
  $('b-coach').hidden = !g.on;
  if (!g.on) { if (panelOpen()) closePanel(); session = null; coach.dismiss(); S.guide.ghost = null; S.guide.tugs = null; haveStick = false; needIndep = false; }
  showBtGhost(); showTugGhost();
  syncMenu();
  renderReference();
}

/** A new scenario or ship: start the coach afresh. */
export function resetGuide() {
  coach.reset(); lastT = NaN; session = null; lastCtx = null; if (panelOpen()) closePanel();
  renderReference();
}

/** The suggested pod settings for the docking stick, as outlines on the dials, levers and bow-thruster slider. */
function updateGhost(dt: number, c: Ctx) {
  const g = S.guide, rt = S.rt, was = needIndep;
  needIndep = false;
  if (!g.vectors || !rt.canJoy || rt.lever === 'joy') { g.ghost = null; haveStick = false; }
  else {
    const h = rt.model.h, st = rt.state, cur = rt.env.current(st.n, st.e);
    const btEff = thrusterEff(st.u - (Math.cos(st.psi) * cur[0] + Math.sin(st.psi) * cur[1]), rt.spec);
    const stick = dockingStick(c, { surge: h.M[0], sway: h.M[4], yaw: h.M[8] }, joyLimits(rt.spec, btEff));
    if (!stick) { g.ghost = null; haveStick = false; }
    else if (rt.lever !== 'indep') { g.ghost = null; haveStick = false; needIndep = true; }     // the two pods must be free to differ
    else {
      const k = haveStick ? Math.min(1, dt / 4) : 1;
      stickS = { x: stickS.x + (stick.x - stickS.x) * k, y: stickS.y + (stick.y - stickS.y) * k, r: stickS.r + (stick.r - stickS.r) * k };
      haveStick = true;
      g.ghost = ghostFromStick(rt.spec, st, stickS, btEff);
    }
  }
  // the two assist tugs: what the docking rule would order
  const h = rt.model.h;
  g.tugs = g.vectors && rt.tugs.length === 2 ? tugOrders(c, { surge: h.M[0], sway: h.M[4], yaw: h.M[8] }) : null;
  showBtGhost();
  showTugGhost();
  if (needIndep !== was && panelOpen()) render();
}
const POWER: Record<number, string> = { 0.25: 'QUARTER', 0.5: 'HALF', 0.75: 'THREE QUARTERS', 1: 'FULL' };
/** The suggested tug orders as outlines on the TUGS sliders and a line in the standard words under each. */
function showTugGhost() {
  const tg = S.guide.vectors ? S.guide.tugs : null;
  S.rt?.tugs.forEach((_, i) => {
    const el = document.getElementById('tgg-' + i), tx = document.getElementById('tgs-' + i), o = tg?.[i];
    if (!el || !tx) return;
    el.hidden = tx.hidden = !o;
    if (!o) return;
    el.style.setProperty('--g', String((o.order + 1) / 2));
    tx.textContent = `Suggested: ${o.order === 0 ? 'STOP' : `${o.order > 0 ? 'PUSH' : 'PULL'} ${POWER[Math.abs(o.order)]}`}${o.cut ? ' (all she can give)' : ''}`;
  });
}
function showBtGhost() {
  const el = $('bt-ghost'), b = S.guide.vectors ? S.guide.ghost?.bt : undefined;
  if (b === undefined) el.hidden = true;
  else { el.hidden = false; el.style.setProperty('--g', String((Math.max(-1, Math.min(1, b)) + 1) / 2)); }
}

/** Every slow tick (about 10 Hz): advance the coach, the drill or the exercise and show or clear what they say. Does nothing while the guide is off. */
export function updateGuide() {
  const g = S.guide;
  if (!g.on || !S.rt) return;
  const rt = S.rt, t = rt.state.t, dt = Number.isFinite(lastT) ? Math.max(0, Math.min(2, t - lastT)) : 0;
  lastT = t;
  const ctx = guideCtx(rt, S.berth.target, S.quay);
  lastCtx = ctx;
  updateGhost(dt, ctx);
  if (session && running()) {
    if (!g.steps) { session = null; if (panelOpen()) render(); return; }
    if (session.kind === 'proc') session.runner.step(ctx, dt); else session.run.update(ctx, rt);
    if (over()) finish(session); else if (panelOpen()) render();
    return;                                                           // no tips over a drill or an exercise
  }
  if (session && panelOpen() && tab === 'debrief') return;              // nor over its figures
  const before = coach.current?.id ?? null;
  const card = coach.step(ctx, dt, { tips: g.tips, seen: g.seen }), now = card?.id ?? null, open = panelOpen();
  if (now !== before) {
    if (card) {
      if (otherPanelOpen()) deferred = true;
      else if (!open) openPanel('hints', true);
      else if (tab === 'hints' || card.tip!.prio >= 3) show('hints');
      else render();                                                  // the player is reading another tab: only mark this one
    } else { deferred = false; if (open && byTip) closePanel(); else if (open) render(); }
  } else if (card && !open) {
    if (otherPanelOpen()) deferred = true;                                          // covered by another panel: wait
    else if (deferred) { deferred = false; openPanel('hints', true); }
    else coach.dismiss();                                                           // the player closed it: leave it be
  } else if (open) render();                                                         // the drills she can do follow her speed and her tugs
}

// ---------------------------------------------------------------- start-up
export function initGuide(h: typeof hooks) {
  hooks = h;
  const g = S.guide;
  ($('g-on') as HTMLInputElement).onchange = e => {
    g.on = (e.target as HTMLInputElement).checked;
    syncGuide();
    if (g.on && !g.seen.has('intro')) { intro = true; openPanel('hints'); }
  };
  ($('g-tips') as HTMLInputElement).onchange = e => { g.tips = (e.target as HTMLInputElement).checked; if (!g.tips) { coach.dismiss(); if (byTip) closePanel(); else if (panelOpen()) render(); } syncMenu(); };
  ($('g-steps') as HTMLInputElement).onchange = e => { g.steps = (e.target as HTMLInputElement).checked; if (!g.steps) session = null; if (panelOpen()) render(); syncMenu(); };
  ($('g-vec') as HTMLInputElement).onchange = e => { g.vectors = (e.target as HTMLInputElement).checked; if (!g.vectors) { g.ghost = null; g.tugs = null; haveStick = false; needIndep = false; } showBtGhost(); showTugGhost(); syncMenu(); };
  $('seg-glevel').querySelectorAll('button').forEach(b => ((b as HTMLButtonElement).onclick = () => { g.level = b.dataset.v as Level; syncMenu(); if (panelOpen()) render(); }));
  $('g-forget').onclick = () => { g.seen.clear(); coach.reset(); syncMenu(); answer('Every tip can show again.'); };
  $('p-coach').addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-see]'); if (!b) return;
    const see = b.dataset.see!; hooks.see({ t: +see, what: b.dataset.what!, back: () => { openPanel('debrief'); $('coach-body').querySelector<HTMLElement>(`[data-see="${see}"]`)?.focus(); } });
  });
  $('p-coach').addEventListener('click', e => { const a = (e.target as HTMLElement).closest('button')?.dataset.a; if (a) onButton(a); });      // the buttons in the list and the row below it
  mark = tabRow($('coach-tabs'), t => { byTip = false; show(t as Tab); }) as typeof mark;
  $('coach-draft').hidden = !UNREAD;
  $('b-coach').onclick = () => {
    if (panelOpen()) { if (tab === 'hints') coach.dismiss(); closePanel(); return; }
    intro = !session && !coach.current && !g.seen.has('intro');
    openPanel(running() ? 'drills' : session ? 'debrief' : coach.current || intro ? 'hints' : tab === 'hints' && g.steps ? 'drills' : tab);
  };
  syncGuide();
}
