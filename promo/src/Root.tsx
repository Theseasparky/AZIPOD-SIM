import { Composition, Folder } from 'remotion';
import { Reel } from './Reel';
import { Cover } from './Cover';
import { FPS, H, TOTAL, W } from './timeline';

export const Root = () => (
  <Folder name="Instagram">
    <Composition id="Reel" component={Reel} durationInFrames={TOTAL} fps={FPS} width={W} height={H} defaultProps={{ music: true }} />
    <Composition id="ReelSilent" component={Reel} durationInFrames={TOTAL} fps={FPS} width={W} height={H} defaultProps={{ music: false }} />
    <Composition id="Cover" component={Cover} durationInFrames={1} fps={FPS} width={W} height={H} />
  </Folder>
);
