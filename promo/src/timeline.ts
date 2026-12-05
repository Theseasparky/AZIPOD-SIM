// 30 fps, 120 BPM: one beat is 15 frames, so every cut lands on a beat of public/music.wav (scripts/music.py).
export const FPS = 30;
export const W = 1080, H = 1920;

export type Shot = { clip: string; from: number; len: number; lines: { text: string; accent?: string; at?: number }[]; kicker?: string };

// The 3D clips are real frames from the app (scripts/capture.mjs), nothing re-rendered or retouched.
export const HOOK = { clip: 's01-hero', from: 0, len: 75 };
export const SHOTS: Shot[] = [
  { clip: 's03-pods', from: 75, len: 45, kicker: 'NO BRAKES', lines: [{ text: 'Pods that' }, { text: 'spin 360°', accent: 'spin 360°' }] },
  { clip: 's04-ulcv', from: 120, len: 45, kicker: '24,000 BOXES', lines: [{ text: '400 m' }, { text: 'container ships' }] },
  { clip: 's08-lock', from: 165, len: 45, kicker: 'SUPERTANKER', lines: [{ text: '6 m to spare' }, { text: 'in the lock', accent: 'lock' }] },
  { clip: 's07-night', from: 210, len: 45, kicker: 'PORTMIAMI', lines: [{ text: 'Real ports.' }, { text: 'Real charts.', accent: 'Real charts.' }] },
  { clip: 's05-ice', from: 255, len: 45, kicker: '3 AZIPODS', lines: [{ text: 'Icebreakers' }] },
  { clip: 's06-escort', from: 300, len: 45, kicker: '80 T BOLLARD PULL', lines: [{ text: 'Tugs' }] },
  { clip: 's09-fast', from: 345, len: 45, kicker: '36 KNOTS', lines: [{ text: 'Fast ferries' }] },
];
export const UI = { clip: 's10-ui', from: 390, len: 90 };
export const GRID = { from: 480, len: 90 };
export const CTA = { from: 570, len: 120 };
export const TOTAL = 690;
export const ACCENT = '#ff9a1f';    // the app's orange (active buttons)
export const URL = 'shipshape.skipjack.app';
