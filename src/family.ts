// "More from the same author": the author's other free maritime apps, shown as quiet cards in the menu and on the
// About page, one footer line on the reading pages and one line after an exercise debrief. The list is built in and
// nothing is fetched for it. Free of the DOM so it can be tested.

export interface FamilyApp { id: string; name: string; line: string; url: string; icon: string }

/** The built-in list. SHIPSHAPE itself is never shown in its own list. */
export const FAMILY: FamilyApp[] = [
  { id: 'moy', name: 'MoY 200 Trainer', line: 'Free exam prep for the IYT Master of Yachts 200 Tons Limited: lessons, flashcards, quizzes and mock exams. Works offline.', url: 'https://moy.skipjack.app/', icon: 'MoY' },
  { id: 'aec', name: 'AEC Engineer', line: 'The MCA Approved Engine Course 1 and 2 syllabus with guides, flashcards and mock exams, and a maintenance toolkit for your own vessel.', url: 'https://aec.skipjack.app/', icon: 'AEC' },
];

/** The one app the debrief line points to. */
export const DEBRIEF_APP = 'moy';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** The cards, as markup. Each link carries data-family so a click can be counted. */
export function cardsHtml(apps: FamilyApp[]) {
  return `<ul class="family">${apps.map(a => `<li><a class="fam-card" href="${esc(a.url)}" target="_blank" rel="noopener" data-family="${esc(a.id)}"><span class="fam-icon" aria-hidden="true">${esc(a.icon)}</span><span class="fam-text"><b>${esc(a.name)}</b><span>${esc(a.line)}</span></span></a></li>`).join('')}</ul>`;
}
/** One line of links for a page footer: names only. */
export function footerLine(apps: FamilyApp[], lead: string) {
  return `<p class="family-foot">${esc(lead)}: ${apps.map(a => `<a href="${esc(a.url)}" rel="noopener">${esc(a.name)}</a>`).join(' · ')}</p>`;
}
/** The quiet line after an exercise debrief, or '' when the list has no such app. */
export function debriefLine(apps: FamilyApp[], id = DEBRIEF_APP) {
  const a = apps.find(x => x.id === id);
  return a ? `<p class="hint family-line">Studying for your Master of Yachts? Practise the theory with the free <a href="${esc(a.url)}" target="_blank" rel="noopener" data-family="${esc(a.id)}">${esc(a.name)}</a>.</p>` : '';
}
