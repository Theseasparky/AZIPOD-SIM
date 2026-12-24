import React from 'react';
import { AbsoluteFill, Img, interpolate, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { ACCENT, CTA, GRID, HOOK, SHOTS, UI, URL } from './timeline';
import { FONT } from './font';
import { Anchor, Clip, Flash, Kicker, Lines, Shade } from './parts';
import { Mix, Soundtrack } from './audio';
import timing from '../public/vo/timing.json';

export const SAFE_X = 84;          // keep clear of the Reels side buttons
export const CAP_TOP = 300;        // below the Reels header

// ---------------------------------------------------------------- 0-2.5 s: the hook (text on frame 0, horn under it)
const Hook: React.FC = () => {
  const f = useCurrentFrame(), { fps } = useVideoConfig();
  const big = spring({ frame: f - 36, fps, config: { damping: 9, stiffness: 160 } });
  const shake = f >= 36 && f < 50 ? Math.sin(f * 2.7) * (50 - f) * 0.9 : 0;
  return (
    <AbsoluteFill>
      <Clip name={HOOK.clip} punch={false} />
      <Shade top={0.8} bottom={0.2} />
      <div style={{ position: 'absolute', top: CAP_TOP - 20, left: SAFE_X, right: SAFE_X }}>
        <Kicker text="POV: YOU'RE THE CAPTAIN" />
        <div style={{ height: 26 }} />
        <Lines lines={[{ text: 'You have' }, { text: 'ONE job:' }]} delay={-20} size={124} />
        <div style={{ height: 10 }} />
        <div style={{ fontFamily: FONT, fontWeight: 900, fontSize: 196, letterSpacing: -6, lineHeight: 0.95, color: ACCENT, opacity: big,
          transform: `translateX(${shake}px) scale(${0.4 + 0.6 * big}) rotate(${(1 - big) * -8}deg)`, transformOrigin: 'left center',
          textShadow: '0 10px 40px rgba(0,0,0,.6)' }}>park<br />this.</div>
      </div>
      <div style={{ position: 'absolute', bottom: 470, left: SAFE_X, fontFamily: FONT, fontWeight: 600, fontSize: 40, color: 'rgba(255,255,255,.9)',
        opacity: interpolate(f, [44, 54], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }), textShadow: '0 2px 12px rgba(0,0,0,.7)' }}>
        293 m · no brakes · wind on the beam
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- 2.5-13 s: the montage
export const Montage: React.FC<{ s: Pick<(typeof SHOTS)[number], 'clip' | 'kicker' | 'lines'> }> = ({ s }) => (
  <AbsoluteFill>
    <Clip name={s.clip} />
    <Shade />
    <div style={{ position: 'absolute', top: CAP_TOP, left: SAFE_X, right: SAFE_X }}>
      {s.kicker && <Kicker text={s.kicker} />}
      <div style={{ height: 22 }} />
      <Lines lines={s.lines} />
    </div>
  </AbsoluteFill>
);

// ---------------------------------------------------------------- 13-16 s: the real app on a phone
type CapLine = { text: string; accent?: string };
export const Phone: React.FC<{ lines?: CapLine[]; bg?: string }> = ({ lines = [{ text: 'Real controls.' }, { text: 'Real physics.', accent: 'Real physics.' }], bg = 's07-night' }) => {
  const f = useCurrentFrame(), { fps } = useVideoConfig();
  const k = spring({ frame: f, fps, config: { damping: 16, stiffness: 120 } });
  const w = 760, h = Math.round(w * 16 / 9);
  return (
    <AbsoluteFill style={{ background: '#05090e' }}>
      <Clip name={bg} punch={false} rate={0.5} style={{ filter: 'blur(28px) brightness(.55) saturate(1.3)', transform: 'scale(1.2)' }} />
      <div style={{ position: 'absolute', top: CAP_TOP - 40, left: 0, right: 0, textAlign: 'center' }}>
        <Lines lines={lines} size={104} align="center" delay={4} />
      </div>
      <div style={{ position: 'absolute', left: (1080 - w) / 2, top: 560, width: w, height: h, borderRadius: 64, overflow: 'hidden',
        border: '10px solid #1c232c', boxShadow: '0 40px 120px rgba(0,0,0,.7), 0 0 0 2px #3a4553',
        transform: `translateY(${(1 - k) * 700}px) rotate(${(1 - k) * 8}deg)` }}>
        <Clip name={UI.clip} punch={false} />
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- 16-19 s: every ship in the fleet
const SHIPS = ['spirit', 'ulcv', 'kvlcc2', 'icebreaker', 'hsc-cat', 'superyacht', 'asd-tug', 'lng', 'frigate', 'psv', 'panamax-rotor', 'ropax', 'lady',
  'push-convoy', 'vsp-tug', 'kcs', 'ahts', 'cruise-shaft', 'expedition-yacht', 'tanker-38k', 'rotor-tug', 'panamax', 'becancour', 'kvlcc2-ballast', 'tanker-38k-ballast'];
const Grid: React.FC = () => {
  const f = useCurrentFrame(), { fps } = useVideoConfig();
  const n = Math.min(25, Math.floor(interpolate(f, [0, 30], [1, 25.99], { extrapolateRight: 'clamp' })));
  const zoom = interpolate(f, [0, GRID.len], [1.12, 1.0]);
  const label = spring({ frame: f - 30, fps, config: { damping: 12, stiffness: 160 } });
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <div style={{ position: 'absolute', inset: 0, display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gridTemplateRows: 'repeat(5, 1fr)', gap: 6, transform: `scale(${zoom})` }}>
        {SHIPS.map((id, i) => {
          const k = spring({ frame: f - i * 1.2, fps, config: { damping: 14, stiffness: 260 } });
          return <div key={id} style={{ overflow: 'hidden', opacity: k, transform: `scale(${0.6 + 0.4 * k})` }}>
            <Img src={staticFile(`ships/${id}.jpg`)} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: '55% 60%', transform: 'scale(1.5)' }} />
          </div>;
        })}
      </div>
      <AbsoluteFill style={{ background: `rgba(0,6,12,${0.15 + 0.5 * label})` }} />
      <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', fontFamily: FONT, color: '#fff', textAlign: 'center' }}>
        <div style={{ fontWeight: 900, fontSize: 340, lineHeight: 0.9, letterSpacing: -12, color: ACCENT, textShadow: '0 10px 50px rgba(0,0,0,.6)' }}>{n}</div>
        <div style={{ fontWeight: 900, fontSize: 120, letterSpacing: -2, textShadow: '0 6px 30px rgba(0,0,0,.6)' }}>SHIPS</div>
        <div style={{ height: 30 }} />
        <div style={{ opacity: label, transform: `scale(${0.7 + 0.3 * label})`, fontWeight: 700, fontSize: 56, lineHeight: 1.3, textShadow: '0 4px 20px rgba(0,0,0,.8)' }}>
          30 scenarios<br />Miami · Los Angeles · Split · Amsterdam
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- 19-23 s: call to action
export const Cta: React.FC<{ bg?: string; tagline?: string; prompt?: React.ReactNode }> = ({ bg = 's01-hero', tagline = 'Free ship simulator', prompt }) => {
  const f = useCurrentFrame(), { fps } = useVideoConfig();
  const sp = (d: number, s = 180) => spring({ frame: f - d, fps, config: { damping: 13, stiffness: s } });
  const pulse = 1 + 0.035 * Math.sin(Math.max(0, f - 40) / 5);
  const chip = (t: string, d: number) => (
    <span style={{ display: 'inline-block', margin: '0 8px 14px', padding: '14px 26px', borderRadius: 999, border: '2px solid rgba(255,255,255,.35)', background: 'rgba(255,255,255,.08)',
      fontWeight: 600, fontSize: 38, opacity: sp(d), transform: `translateY(${(1 - sp(d)) * 30}px)` }}>{t}</span>
  );
  return (
    <AbsoluteFill style={{ background: '#05090e', fontFamily: FONT, color: '#fff' }}>
      <Clip name={bg} punch={false} rate={0.6} style={{ filter: 'brightness(.42) saturate(1.2)' }} />
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse at 50% 42%, rgba(0,0,0,0) 0%, rgba(0,6,12,.75) 75%)' }} />
      <div style={{ position: 'absolute', top: 290, left: 0, right: 0, textAlign: 'center' }}>
        <Img src={staticFile('icon.png')} style={{ width: 200, height: 200, borderRadius: 46, boxShadow: '0 20px 60px rgba(0,0,0,.6)', transform: `scale(${sp(0, 220)})` }} />
        <div style={{ height: 34 }} />
        <div style={{ fontWeight: 900, fontSize: 132, letterSpacing: -2, transform: `scale(${sp(4)})` }}>SHIPSHAPE</div>
        <div style={{ fontWeight: 700, fontSize: 60, color: ACCENT, marginTop: 6, opacity: sp(9) }}>{tagline}</div>
        <div style={{ height: 44 }} />
        <div style={{ padding: '0 80px' }}>{chip('Plays in your browser', 14)}{chip('No download', 17)}{chip('Works offline', 20)}{chip('Phone · Tablet · PC', 23)}</div>
        <div style={{ height: 40 }} />
        <div style={{ display: 'inline-block', background: ACCENT, color: '#0b0d10', fontWeight: 800, fontSize: 54, padding: '26px 48px', borderRadius: 22,
          transform: `scale(${sp(28, 200) * pulse})`, boxShadow: '0 16px 50px rgba(255,154,31,.35)' }}>{URL}</div>
        <div style={{ fontWeight: 600, fontSize: 40, marginTop: 22, opacity: sp(34) * 0.9 }}>Link in bio</div>
      </div>
      <div style={{ position: 'absolute', bottom: 430, left: 0, right: 0, textAlign: 'center', opacity: sp(50), transform: `translateY(${(1 - sp(50)) * 40}px)` }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 18, fontWeight: 700, fontSize: 44, background: 'rgba(0,0,0,.45)', padding: '18px 34px', borderRadius: 18 }}>
          {prompt ?? <>Comment <Anchor size={48} color={ACCENT} /> if you'd dock it first try</>}
        </span>
      </div>
    </AbsoluteFill>
  );
};

export const Reel: React.FC<Mix> = (mix) => {
  const cuts = [...SHOTS.map(s => s.from), UI.from, GRID.from, CTA.from];
  return (
    <AbsoluteFill style={{ background: '#000', fontFamily: FONT }}>
      <Sequence durationInFrames={HOOK.len}><Hook /></Sequence>
      {SHOTS.map(s => <Sequence key={s.clip} from={s.from} durationInFrames={s.len}><Montage s={s} /></Sequence>)}
      <Sequence from={UI.from} durationInFrames={UI.len}><Phone /></Sequence>
      <Sequence from={GRID.from} durationInFrames={GRID.len}><Grid /></Sequence>
      <Sequence from={CTA.from} durationInFrames={CTA.len}><Cta /></Sequence>
      {cuts.map(c => <Sequence key={c} from={c} durationInFrames={6}><Flash /></Sequence>)}
      <Soundtrack reel="reel" music="music.wav" lines={timing.reel} mix={mix} />
    </AbsoluteFill>
  );
};
