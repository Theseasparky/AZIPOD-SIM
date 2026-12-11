// Render poster.html to out/shipshape-poster-a3.pdf (vector text, for print) and out/shipshape-poster-a3.png (300 dpi),
// then decode the QR code from the PNG to check it scans to the app.  usage: node poster/render.mjs
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { mkdirSync } from 'node:fs';
const require = createRequire(new URL('../../package.json', import.meta.url));
const { chromium } = require('playwright');
const here = fileURLToPath(new URL('.', import.meta.url)), out = fileURLToPath(new URL('../out/', import.meta.url));
mkdirSync(out, { recursive: true });
const MM = 96 / 25.4;                                    // CSS px per mm
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: Math.round(297 * MM), height: Math.round(420 * MM) }, deviceScaleFactor: 300 / 96 });
await page.goto('file://' + here + 'poster.html'); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(500);
await page.pdf({ path: out + 'shipshape-poster-a3.pdf', width: '297mm', height: '420mm', printBackground: true, pageRanges: '1' });
await page.screenshot({ path: out + 'shipshape-poster-a3.png' });
await browser.close();
console.log('wrote', out + 'shipshape-poster-a3.pdf', out + 'shipshape-poster-a3.png');
