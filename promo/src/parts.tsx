import React from 'react';
import { AbsoluteFill, Easing, interpolate, OffthreadVideo, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { ACCENT } from './timeline';
import { FONT } from './font';

/** A captured clip, with a short zoom punch on the cut and a slow push-in after it. */
export const Clip: React.FC<{ name: string; rate?: number; punch?: boolean; style?: React.CSSProperties }> = ({ name, rate = 1, punch = true, style }) => {
  const f = useCurrentFrame(), { fps } = useVideoConfig();
  const pop = punch ? spring({ frame: f, fps, config: { damping: 18, stiffness: 180 } }) : 1;
  const s = interpolate(pop, [0, 1], [1.16, 1.0]) * (1 + f * 0.0012);
  return (
    <AbsoluteFill style={{ overflow: 'hidden', ...style }}>
      <OffthreadVideo src={staticFile(`clips/${name}.mp4`)} muted playbackRate={rate} style={{ width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${s})` }} />
    </AbsoluteFill>
  );
};

/** Dark gradient behind the captions so white text reads over sky and water alike. */
export const Shade: React.FC<{ top?: number; bottom?: number }> = ({ top = 0.75, bottom = 0.35 }) => (
  <AbsoluteFill style={{ background: `linear-gradient(180deg, rgba(0,8,16,${top}) 0%, rgba(0,8,16,0) 42%, rgba(0,8,16,0) 70%, rgba(0,8,16,${bottom}) 100%)` }} />
);

export const Kicker: React.FC<{ text: string; delay?: number }> = ({ text, delay = 0 }) => {
  const f = useCurrentFrame(), { fps } = useVideoConfig();
  const k = spring({ frame: f - delay, fps, config: { damping: 14, stiffness: 220 } });
  return (
    <div style={{ display: 'inline-block', background: ACCENT, color: '#0b0d10', fontFamily: FONT, fontWeight: 800, fontSize: 40, letterSpacing: 6,
      padding: '12px 26px 10px', borderRadius: 12, transform: `scale(${k}) rotate(${(1 - k) * -6}deg)`, transformOrigin: 'left center', boxShadow: '0 10px 30px rgba(0,0,0,.35)' }}>{text}</div>
  );
};

/** Big caption lines, each springing up a few frames after the one before. */
export const Lines: React.FC<{ lines: { text: string; accent?: string }[]; size?: number; delay?: number; align?: 'left' | 'center' }> = ({ lines, size = 132, delay = 2, align = 'left' }) => {
  const f = useCurrentFrame(), { fps } = useVideoConfig();
  return (
    <div style={{ textAlign: align }}>
      {lines.map((l, i) => {
        const k = spring({ frame: f - delay - i * 3, fps, config: { damping: 15, stiffness: 200 } });
        return (
          <div key={i} style={{ overflow: 'visible', lineHeight: 1.0 }}>
            <div style={{ display: 'inline-block', fontFamily: FONT, fontWeight: 900, fontSize: size, letterSpacing: -3, color: l.accent === l.text ? ACCENT : '#fff',
              textShadow: '0 6px 28px rgba(0,0,0,.55), 0 2px 4px rgba(0,0,0,.5)', opacity: k, transform: `translateY(${(1 - k) * 60}px) scale(${0.85 + 0.15 * k})`, transformOrigin: align === 'left' ? 'left bottom' : 'center bottom' }}>
              {l.text}
            </div>
          </div>
        );
      })}
    </div>
  );
};

/** White flash on a cut, fading over a few frames. */
export const Flash: React.FC = () => {
  const f = useCurrentFrame();
  return <AbsoluteFill style={{ background: '#fff', opacity: interpolate(f, [0, 5], [0.45, 0], { extrapolateRight: 'clamp', easing: Easing.out(Easing.quad) }), pointerEvents: 'none' }} />;
};

export const Anchor: React.FC<{ size: number; color?: string }> = ({ size, color = '#fff' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" style={{ verticalAlign: 'middle' }}>
    <circle cx="12" cy="5" r="2.2" /><path d="M12 7.2V21" /><path d="M7.5 11h9" /><path d="M4 13.5c0 4.2 3.6 7.5 8 7.5s8-3.3 8-7.5" /><path d="M2.5 15l1.5-1.5L5.5 15" /><path d="M18.5 15l1.5-1.5 1.5 1.5" />
  </svg>
);
