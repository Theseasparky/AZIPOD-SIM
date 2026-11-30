import { Composition, Folder } from 'remotion';
import { Reel } from './Reel';
import { Yacht, YACHT_TOTAL } from './Yacht';
import { Chart, CHART_TOTAL } from './Chart';
import { Cover } from './Cover';
import { FPS, H, TOTAL, W } from './timeline';

// Each reel in three mixes: voice-over + music (post this), voice only (add a trending sound in Instagram under it),
// and music only.
const MIXES = [['', true, true], ['Voice', false, true], ['Music', true, false]] as const;
export const Root = () => (
  <>
    <Folder name="Ships">
      {MIXES.map(([n, music, voice]) => <Composition key={n} id={`Reel${n}`} component={Reel} durationInFrames={TOTAL} fps={FPS} width={W} height={H} defaultProps={{ music, voice }} />)}
      <Composition id="Cover" component={Cover} durationInFrames={1} fps={FPS} width={W} height={H} defaultProps={{ bg: 'cover-bg.jpg', top: 'CAN YOU', accent: 'PARK THIS?' }} />
    </Folder>
    <Folder name="Yachting">
      {MIXES.map(([n, music, voice]) => <Composition key={n} id={`Yacht${n}`} component={Yacht} durationInFrames={YACHT_TOTAL} fps={FPS} width={W} height={H} defaultProps={{ music, voice }} />)}
      <Composition id="YachtCover" component={Cover} durationInFrames={1} fps={FPS} width={W} height={H} defaultProps={{ bg: 'cover-yacht-bg.jpg', top: 'CAN YOU', accent: 'MED MOOR?' }} />
    </Folder>
    <Folder name="Chart">
      {MIXES.map(([n, music, voice]) => <Composition key={n} id={`Chart${n}`} component={Chart} durationInFrames={CHART_TOTAL} fps={FPS} width={W} height={H} defaultProps={{ music, voice }} />)}
      <Composition id="ChartCover" component={Cover} durationInFrames={1} fps={FPS} width={W} height={H} defaultProps={{ bg: 'cover-chart-bg.jpg', top: 'CAN YOU READ', accent: 'THE FUTURE?', size: 128 }} />
    </Folder>
  </>
);
