import React from 'react';
import { AbsoluteFill, interpolate, Sequence, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { ACCENT } from './timeline';
import { FONT } from './font';
import { Anchor, Clip, Flash, Kicker, Lines } from './parts';
import { Cta, SAFE_X } from './Reel';
import { Mix, Soundtrack } from './audio';
import timing from '../public/vo/timing.json';

// The 2D cut: the chart, the forecast line, PRED+IF, AIS, bow and stern speeds. These clips are the app's own
// screen, interface and all, so the captions sit on a dark card over the open water below the ship, not over the HUD.
// 30 fps; cuts on the beat of public/music-chart.wav (scripts/music.py chart).
export const CHART_TOTAL = 690;
type Cap = { text: string; accent?: string };
const SHOTS: { clip: string; from: number; len: number; kicker: string; lines: Cap[] }[] = [
  { clip: 'c02-predif', from: 90, len: 90, kicker: 'PRED + IF', lines: [{ text: 'What if' }, { text: 'you turned?', accent: 'you turned?' }] },
  { clip: 'c03-enc', from: 180, len: 90, kicker: 'RIJKSWATERSTAAT ENC', lines: [{ text: 'Real charts.' }, { text: 'Real depths.', accent: 'Real depths.' }] },
  { clip: 'c04-night', from: 270, len: 75, kicker: 'IALA BUOYAGE', lines: [{ text: 'Lights flash' }, { text: 'for real.', accent: 'for real.' }] },
  { clip: 'c05-ais', from: 345, len: 75, kicker: 'AIS · 2 CLOSE', lines: [{ text: 'Traffic that' }, { text: "won't wait.", accent: "won't wait." }] },
  { clip: 'c06-dock', from: 420, len: 90, kicker: 'READ TO 0.01 m/s', lines: [{ text: 'Bow & stern' }, { text: 'speeds.', accent: 'speeds.' }] },
  { clip: 'c07-wide', from: 510, len: 60, kicker: 'PORT OF LONG BEACH', lines: [{ text: 'Sea buoy' }, { text: 'to berth.', accent: 'to berth.' }] },
];
const CTA_FROM = 570;
const CARD_TOP = 1060;

const Card: React.FC<{ kicker: string; children: React.ReactNode }> = ({ kicker, children }) => {
  const f = useCurrentFrame(), { fps } = useVideoConfig();
  const k = spring({ frame: f, fps, config: { damping: 16, stiffness: 200 } });
  return (
    <div style={{ position: 'absolute', top: CARD_TOP, left: SAFE_X - 30, right: SAFE_X - 30, padding: '34px 40px 40px', borderRadius: 34,
      background: 'rgba(8,14,22,.82)', backdropFilter: 'blur(14px)', boxShadow: '0 20px 60px rgba(0,0,0,.45)', border: '1px solid rgba(255,255,255,.08)',
      opacity: k, transform: `translateY(${(1 - k) * 60}px)` }}>
      <Kicker text={kicker} delay={2} />
      <div style={{ height: 18 }} />
      {children}
    </div>
  );
};

const Shot: React.FC<{ s: (typeof SHOTS)[number] }> = ({ s }) => (
  <AbsoluteFill>
    <Clip name={s.clip} />
    <Card kicker={s.kicker}><Lines lines={s.lines} size={112} delay={4} /></Card>
  </AbsoluteFill>
);

const Hook: React.FC = () => {
  const f = useCurrentFrame(), { fps } = useVideoConfig();
  const big = spring({ frame: f - 30, fps, config: { damping: 11, stiffness: 150 } });
  // a ring that pulses on the forecast line's end, while the voice says "this magenta line"
  const ring = interpolate(f % 30, [0, 29], [0, 1]);
  return (
    <AbsoluteFill>
      <Clip name="c01-pred" punch={false} />
      <div style={{ position: 'absolute', left: 540 - 60, top: 470 - 60, width: 120, height: 120, borderRadius: 999, border: `6px solid ${ACCENT}`,
        opacity: (1 - ring) * interpolate(f, [0, 6, 50, 60], [0, 1, 1, 0], { extrapolateRight: 'clamp' }), transform: `scale(${0.6 + ring * 1.2})` }} />
      <Card kicker="POV: YOU CAN SEE THE FUTURE">
        <Lines lines={[{ text: 'This line is' }]} delay={-20} size={100} />
        <div style={{ fontFamily: FONT, fontWeight: 900, fontSize: 132, letterSpacing: -4, lineHeight: 0.98, color: ACCENT, opacity: big,
          transform: `translateY(${(1 - big) * 40}px) scale(${0.7 + 0.3 * big})`, transformOrigin: 'left center' }}>3 minutes<br />from now.</div>
      </Card>
    </AbsoluteFill>
  );
};

export const Chart: React.FC<Mix> = (mix) => (
  <AbsoluteFill style={{ background: '#000', fontFamily: FONT }}>
    <Sequence durationInFrames={90}><Hook /></Sequence>
    {SHOTS.map(s => <Sequence key={s.clip} from={s.from} durationInFrames={s.len}><Shot s={s} /></Sequence>)}
    <Sequence from={CTA_FROM} durationInFrames={CHART_TOTAL - CTA_FROM}>
      <Cta bg="c07-wide" tagline="Free ship-handling simulator"
        prompt={<>Tag a navigator <Anchor size={48} color={ACCENT} /> who'd love this</>} />
    </Sequence>
    {[...SHOTS.map(s => s.from), CTA_FROM].map(c => <Sequence key={c} from={c} durationInFrames={6}><Flash /></Sequence>)}
    <Soundtrack reel="chart" music="music-chart.wav" lines={timing.chart} mix={mix} />
  </AbsoluteFill>
);

