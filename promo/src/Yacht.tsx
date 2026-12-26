import React from 'react';
import { AbsoluteFill, interpolate, Sequence, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { ACCENT } from './timeline';
import { FONT } from './font';
import { Clip, Flash, Kicker, Lines, Shade } from './parts';
import { CAP_TOP, Cta, Montage, Phone, SAFE_X } from './Reel';
import { Mix, Soundtrack } from './audio';
import timing from '../public/vo/timing.json';

// The yachting cut: a 90 m superyacht stern-to in Split, the 53.5 m expedition yacht at anchor. 30 fps, cuts on the beat of
// public/music-yacht.wav (scripts/music.py yacht); the voice-over slots are in scripts/vo.json.
export const YACHT_TOTAL = 690;
const SHOTS = [
  { clip: 'y02-anchor', from: 90, len: 60, kicker: 'MED MOOR', lines: [{ text: 'Both anchors' }, { text: 'down.', accent: 'down.' }] },
  { clip: 'y04-top', from: 150, len: 90, kicker: 'STERN-TO', lines: [{ text: 'Back her' }, { text: 'onto the quay.', accent: 'onto the quay.' }] },
  { clip: 'y06-night', from: 240, len: 60, kicker: 'SPLIT, CROATIA', lines: [{ text: 'Real harbour.' }, { text: 'Day or night.', accent: 'Day or night.' }] },
  { clip: 'y05-pearl', from: 300, len: 60, kicker: '53.5 M · TWIN PODS', lines: [{ text: 'Expedition' }, { text: 'yacht.', accent: 'yacht.' }] },
  { clip: 'y07-pearl-day', from: 360, len: 60, kicker: 'TWIN SCREWS', lines: [{ text: 'Wind on' }, { text: 'the beam.', accent: 'the beam.' }] },
];
const UI_FROM = 420, CTA_FROM = 510;

const Hook: React.FC = () => {
  const f = useCurrentFrame(), { fps } = useVideoConfig();
  const big = spring({ frame: f - 40, fps, config: { damping: 11, stiffness: 150 } });
  return (
    <AbsoluteFill>
      <Clip name="y01-hero" punch={false} />
      <Shade top={0.8} bottom={0.25} />
      <div style={{ position: 'absolute', top: CAP_TOP - 20, left: SAFE_X, right: SAFE_X }}>
        <Kicker text="POV: THE OWNER IS WATCHING" />
        <div style={{ height: 26 }} />
        <Lines lines={[{ text: '90 metres.' }, { text: 'Stern-to.' }]} delay={-20} size={124} />
        <div style={{ height: 14 }} />
        <div style={{ fontFamily: FONT, fontWeight: 900, fontSize: 176, letterSpacing: -6, lineHeight: 0.95, color: ACCENT, opacity: big,
          transform: `translateY(${(1 - big) * 50}px) scale(${0.6 + 0.4 * big})`, transformOrigin: 'left center', textShadow: '0 10px 40px rgba(0,0,0,.6)' }}>
          Med moor<br />this.
        </div>
      </div>
      <div style={{ position: 'absolute', bottom: 470, left: SAFE_X, fontFamily: FONT, fontWeight: 600, fontSize: 40, color: 'rgba(255,255,255,.9)',
        opacity: interpolate(f, [50, 60], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }), textShadow: '0 2px 12px rgba(0,0,0,.7)' }}>
        Guests on the aft deck · crosswind · no pressure
      </div>
    </AbsoluteFill>
  );
};

export const Yacht: React.FC<Mix> = (mix) => (
  <AbsoluteFill style={{ background: '#000', fontFamily: FONT }}>
    <Sequence durationInFrames={90}><Hook /></Sequence>
    {SHOTS.map(s => <Sequence key={s.clip} from={s.from} durationInFrames={s.len}><Montage s={s} /></Sequence>)}
    <Sequence from={UI_FROM} durationInFrames={CTA_FROM - UI_FROM}>
      <Phone bg="y06-night" lines={[{ text: 'Real yacht' }, { text: 'controls.', accent: 'controls.' }]} />
    </Sequence>
    <Sequence from={CTA_FROM} durationInFrames={YACHT_TOTAL - CTA_FROM}>
      <Cta bg="y01-hero" tagline="Free yacht & ship simulator"
        prompt={<>Tag a captain who needs the <span style={{ color: ACCENT }}>practice</span></>} />
    </Sequence>
    {[...SHOTS.map(s => s.from), UI_FROM, CTA_FROM].map(c => <Sequence key={c} from={c} durationInFrames={6}><Flash /></Sequence>)}
    <Soundtrack reel="yacht" music="music-yacht.wav" lines={timing.yacht} mix={mix} />
  </AbsoluteFill>
);
