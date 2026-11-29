import React from 'react';
import { Audio, interpolate, Sequence, staticFile } from 'remotion';
import { FPS } from './timeline';

export type VoLine = { at: number; dur: number; text: string };
export type Mix = { music: boolean; voice: boolean };

/** Music under the voice-over: ducked while a line plays, back up in the gaps (with a short ramp either way). */
export const Soundtrack: React.FC<{ reel: string; music: string; lines: VoLine[]; mix: Mix }> = ({ reel, music, lines, mix }) => {
  const duck = (f: number) => {
    if (!mix.voice) return 1;
    const t = f / FPS;
    const d = Math.min(...lines.map(l => t < l.at ? l.at - t : t > l.at + l.dur ? t - l.at - l.dur : 0));
    return interpolate(d, [0, 0.25], [0.26, 1], { extrapolateRight: 'clamp' });
  };
  return (
    <>
      {mix.music && <Audio src={staticFile(music)} volume={f => 0.9 * duck(f)} />}
      {mix.voice && lines.map((l, i) => (
        <Sequence key={i} from={Math.round(l.at * FPS)} durationInFrames={Math.ceil(l.dur * FPS) + 2}>
          <Audio src={staticFile(`vo/${reel}_${i}.wav`)} volume={1} />
        </Sequence>
      ))}
    </>
  );
};
