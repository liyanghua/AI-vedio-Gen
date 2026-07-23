import {useCurrentFrame} from 'remotion';
import {buildBrandOperationsSubtitles} from '../subtitles';
import {brandOperationsTimeline} from '../timeline';
import {Subtitle} from './Subtitle';

const subtitles = buildBrandOperationsSubtitles(brandOperationsTimeline);

type SubtitleTrackProps = {
  accentColor: string;
  riskColor: string;
};

export const SubtitleTrack = ({accentColor, riskColor}: SubtitleTrackProps) => {
  const frame = useCurrentFrame();
  const scene = brandOperationsTimeline.scenes.find(
    (candidate) => frame >= candidate.startFrame && frame < candidate.endFrame,
  );
  if (!scene) return null;

  const cue = subtitles[scene.content.id].find(
    (candidate) => frame >= candidate.startFrame && frame < candidate.endFrame,
  );
  if (!cue) return null;

  return (
    <Subtitle
      text={cue.text}
      accentColor={scene.content.id === 'S09' ? riskColor : accentColor}
    />
  );
};
