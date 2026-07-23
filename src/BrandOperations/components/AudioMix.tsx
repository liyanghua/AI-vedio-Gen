import {Audio, interpolate, Sequence, staticFile} from 'remotion';
import type {BrandOperationsProps} from '../schema';
import {brandNarrationAssetByScene} from '../narrationManifest';
import {brandOperationsTimeline} from '../timeline';

const S09_DUCK_DB = -5;
const DUCK_RAMP_FRAMES = 15;
const MUSIC_FADE_OUT_FRAMES = 90;

export const AMBIENT_BED_CONFIG = {loop: false} as const;

export const getAmbientBedVolume = (frame: number, baseVolume: number) => {
  const s09 = brandOperationsTimeline.scenes.find(
    (scene) => scene.content.id === 'S09',
  );
  if (!s09) return baseVolume;

  const duckedRatio = 10 ** (S09_DUCK_DB / 20);
  const duckRatio =
    frame < s09.startFrame
      ? interpolate(
          frame,
          [s09.startFrame - DUCK_RAMP_FRAMES, s09.startFrame],
          [1, duckedRatio],
          {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
        )
      : interpolate(
          frame,
          [s09.endFrame, s09.endFrame + DUCK_RAMP_FRAMES],
          [duckedRatio, 1],
          {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
        );
  const fadeOut = interpolate(
    frame,
    [
      brandOperationsTimeline.durationInFrames - MUSIC_FADE_OUT_FRAMES,
      brandOperationsTimeline.durationInFrames - 1,
    ],
    [1, 0],
    {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
  );

  return baseVolume * duckRatio * fadeOut;
};

type AudioMixProps = Pick<
  BrandOperationsProps,
  'musicEnabled' | 'musicVolume' | 'narrationEnabled' | 'narrationVolume'
>;

export const AudioMix = ({
  musicEnabled,
  musicVolume,
  narrationEnabled,
  narrationVolume,
}: AudioMixProps) => (
  <>
    {narrationEnabled
      ? brandOperationsTimeline.scenes.map((scene) => {
          const asset = brandNarrationAssetByScene[scene.content.id];
          return (
            <Sequence
              key={scene.content.id}
              from={scene.startFrame}
              durationInFrames={scene.durationInFrames}
              name={`${scene.content.id} narration`}
            >
              <Audio src={staticFile(`brand-operations/audio/narration/${asset.file}`)} volume={narrationVolume} />
            </Sequence>
          );
        })
      : null}
    {musicEnabled ? (
      <Audio
        src={staticFile('brand-operations/audio/music/ambient-bed.mp3')}
        volume={(frame) => getAmbientBedVolume(frame, musicVolume)}
      />
    ) : null}
  </>
);
