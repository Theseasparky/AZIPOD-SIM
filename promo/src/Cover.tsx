import React from 'react';
import { AbsoluteFill, Img, staticFile } from 'remotion';
import { ACCENT } from './timeline';
import { FONT } from './font';

/** Reel cover: the profile grid crops it to the middle 3:4, so everything sits in the centre. */
export const Cover: React.FC<{ bg: string; top: string; accent: string; size?: number }> = ({ bg, top, accent, size = 170 }) => (
  <AbsoluteFill style={{ background: '#000', fontFamily: FONT }}>
    <Img src={staticFile(bg)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
    <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(0,8,16,.15) 0%, rgba(0,8,16,.75) 30%, rgba(0,8,16,.2) 62%)' }} />
    <div style={{ position: 'absolute', top: 500, left: 0, right: 0, textAlign: 'center', color: '#fff' }}>
      <div style={{ display: 'inline-block', background: ACCENT, color: '#0b0d10', fontWeight: 800, fontSize: 42, letterSpacing: 6, padding: '12px 26px', borderRadius: 12 }}>SHIPSHAPE</div>
      <div style={{ fontWeight: 900, fontSize: size, lineHeight: 0.95, letterSpacing: -6, marginTop: 30, textShadow: '0 10px 40px rgba(0,0,0,.6)' }}>{top}<br /><span style={{ color: ACCENT }}>{accent}</span></div>
    </div>
  </AbsoluteFill>
);
