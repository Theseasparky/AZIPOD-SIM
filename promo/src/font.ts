import { staticFile, continueRender, delayRender } from 'remotion';
export const FONT = 'Geologica';
const h = delayRender('font');
const face = new FontFace(FONT, `url(${staticFile('fonts/geologica-latin-full-normal.woff2')}) format('woff2')`, { weight: '100 900' });
face.load().then(f => { (document.fonts as unknown as { add(f: FontFace): void }).add(f); continueRender(h); }).catch(e => { console.error(e); continueRender(h); });
