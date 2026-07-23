import type {ComponentType} from 'react';
import {AbsoluteFill, interpolate, Sequence, useCurrentFrame} from 'remotion';
import type {BrandOperationsSceneContent} from './content';
import type {BrandOperationsSceneId} from './content';
import type {BrandOperationsProps} from './schema';
import type {BrandOperationsSceneProps} from './sceneTypes';
import {brandOperationsTimeline} from './timeline';
import {BrandFrame} from './components/BrandFrame';
import {SceneSubtitleSuppression, Subtitle} from './components/Subtitle';
import {SubtitleTrack} from './components/SubtitleTrack';
import {AudioMix} from './components/AudioMix';
import {DefinitionScene} from './scenes/DefinitionScene';
import {AssetsScene} from './scenes/AssetsScene';
import {HookScene} from './scenes/HookScene';
import {LoopScene} from './scenes/LoopScene';
import {ObjectiveScene} from './scenes/ObjectiveScene';
import {StructuralGapScene} from './scenes/StructuralGapScene';
import {AuthorizationScene} from './scenes/AuthorizationScene';
import {SystemScene} from './scenes/SystemScene';
import {CaseScene} from './scenes/CaseScene';
import {RoadmapScene} from './scenes/RoadmapScene';
import {ConclusionScene} from './scenes/ConclusionScene';
import {brandOperationsTheme} from './theme';

const getPlaceholderSubtitle = (narration: string) => {
  const firstSentence = narration.match(/^.*?[。！？]/)?.[0];
  return firstSentence ?? narration;
};

export const getSceneDisplayHeading = (
  content: BrandOperationsSceneContent,
  title: string,
) => (content.id === 'S01' ? title : content.title);

export const ScenePlaceholder = ({
  content,
  globalStartFrame,
  durationInFrames,
  primaryColor,
  accentColor,
  riskColor,
  cta,
  title,
}: BrandOperationsSceneProps) => {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, 18], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const sceneAccent = content.id === 'S09' ? riskColor : accentColor;

  return (
    <BrandFrame
      sceneId={content.id}
      sceneTitle={content.title}
      globalStartFrame={globalStartFrame}
      sceneDurationInFrames={durationInFrames}
      totalDurationInFrames={brandOperationsTimeline.durationInFrames}
      primaryColor={primaryColor}
      accentColor={sceneAccent}
      missingAssets={['旁白', '场景画面']}
    >
      <AbsoluteFill
        style={{
          alignItems: 'center',
          justifyContent: 'center',
          opacity,
          paddingBottom: 170,
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            width: 1160,
            borderLeft: `10px solid ${sceneAccent}`,
            paddingLeft: 50,
          }}
        >
          <div
            style={{
              color: brandOperationsTheme.colors.muted,
              fontSize: 24,
              fontWeight: 700,
              marginBottom: 22,
            }}
          >
            {content.id} / {content.startSeconds}s–{content.endSeconds}s
          </div>
          <div
            style={{
              color: primaryColor,
              fontSize: 72,
              fontWeight: 750,
              lineHeight: 1.15,
              marginBottom: 30,
            }}
          >
            {getSceneDisplayHeading(content, title)}
          </div>
          <div
            style={{
              color: sceneAccent,
              fontSize: 48,
              fontWeight: 650,
              lineHeight: 1.35,
              maxWidth: 1120,
            }}
          >
            {content.cta ? cta : content.screenText}
          </div>
        </div>
      </AbsoluteFill>
      <Subtitle
        text={getPlaceholderSubtitle(content.narration)}
        accentColor={sceneAccent}
      />
    </BrandFrame>
  );
};

const implementedSceneComponents: Partial<
  Record<BrandOperationsSceneId, ComponentType<BrandOperationsSceneProps>>
> = {
  S01: HookScene,
  S02: StructuralGapScene,
  S03: DefinitionScene,
  S04: AssetsScene,
  S05: ObjectiveScene,
  S06: LoopScene,
  S07: AuthorizationScene,
  S08: SystemScene,
  S09: CaseScene,
  S10: RoadmapScene,
  S11: ConclusionScene,
};

export const getSceneComponent = (sceneId: BrandOperationsSceneId) =>
  implementedSceneComponents[sceneId] ?? ScenePlaceholder;

export const BrandOperationsWhitepaper = (props: BrandOperationsProps) => (
  <AbsoluteFill style={{backgroundColor: props.primaryColor}}>
    {brandOperationsTimeline.scenes.map((scene) => {
      const SceneComponent = getSceneComponent(scene.content.id);

      return (
        <Sequence
          key={scene.content.id}
          from={scene.startFrame}
          durationInFrames={scene.durationInFrames}
          name={`${scene.content.id} ${scene.content.title}`}
        >
          <SceneSubtitleSuppression>
            <SceneComponent
              {...props}
              content={scene.content}
              globalStartFrame={scene.startFrame}
              durationInFrames={scene.durationInFrames}
            />
          </SceneSubtitleSuppression>
        </Sequence>
      );
    })}
    <SubtitleTrack accentColor={props.accentColor} riskColor={props.riskColor} />
    <AudioMix
      narrationEnabled={props.narrationEnabled}
      narrationVolume={props.narrationVolume}
      musicEnabled={props.musicEnabled}
      musicVolume={props.musicVolume}
    />
  </AbsoluteFill>
);
