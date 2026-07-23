import {interpolate, spring, useVideoConfig} from 'remotion';
import {resolveSceneCue, scaleFrameToReference} from '../cues';
import {
  DEFINITION_REFERENCE_DURATION,
  RESOURCE_DECISIONS,
  RESOURCE_NODES,
  definitionSceneData,
  type ResourceDecisionTone,
} from '../sceneData';
import {brandOperationsTheme} from '../theme';

export {RESOURCE_DECISIONS, RESOURCE_NODES};

export const getActiveResourceDecision = (
  frame: number,
  durationInFrames = DEFINITION_REFERENCE_DURATION,
) => {
  const visible = RESOURCE_DECISIONS.filter(
    (decision) =>
      frame >= resolveSceneCue(decision.revealAtRatio, durationInFrames),
  );
  return visible.at(-1) ?? null;
};

const getDecisionColor = (
  tone: ResourceDecisionTone,
  primaryColor: string,
  accentColor: string,
  riskColor: string,
) => {
  if (tone === 'positive') return brandOperationsTheme.colors.positive;
  if (tone === 'primary') return accentColor;
  if (tone === 'risk') return riskColor;
  return primaryColor;
};

type ResourceNetworkProps = {
  frame: number;
  durationInFrames: number;
  primaryColor: string;
  accentColor: string;
  riskColor: string;
};

export const RESOURCE_NETWORK_LAYOUT = {
  networkWidth: 930,
  networkHeight: 650,
  panelWidth: 440,
  gap: 38,
} as const;

const WIDTH = RESOURCE_NETWORK_LAYOUT.networkWidth;
const HEIGHT = RESOURCE_NETWORK_LAYOUT.networkHeight;
const CENTER_X = 465;
const CENTER_Y = 325;
const RADIUS_X = 338;
const RADIUS_Y = 238;

const getNodePosition = (angle: number) => {
  const radians = (angle * Math.PI) / 180;
  return {
    x: CENTER_X + Math.cos(radians) * RADIUS_X,
    y: CENTER_Y + Math.sin(radians) * RADIUS_Y,
  };
};

export const ResourceNetwork = ({
  frame,
  durationInFrames,
  primaryColor,
  accentColor,
  riskColor,
}: ResourceNetworkProps) => {
  const {fps} = useVideoConfig();
  const designFrame = scaleFrameToReference(
    frame,
    durationInFrames,
    DEFINITION_REFERENCE_DURATION,
  );
  const centerEntrance = spring({
    frame: designFrame,
    fps,
    config: {damping: 18, stiffness: 120},
  });
  const flowOffset = -(designFrame * 4) % 64;
  const activeDecision = getActiveResourceDecision(frame, durationInFrames);

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: RESOURCE_NETWORK_LAYOUT.gap,
      }}
    >
      <div style={{position: 'relative', width: WIDTH, height: HEIGHT}}>
        <svg
          width={WIDTH}
          height={HEIGHT}
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          style={{position: 'absolute', inset: 0}}
        >
          {RESOURCE_NODES.map((node, index) => {
            const position = getNodePosition(node.angle);
            const lineProgress = interpolate(
              designFrame,
              [36 + index * 16, 76 + index * 16],
              [0, 1],
              {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
            );

            return (
              <line
                key={`line-${node.id}`}
                x1={CENTER_X}
                y1={CENTER_Y}
                x2={CENTER_X + (position.x - CENTER_X) * lineProgress}
                y2={CENTER_Y + (position.y - CENTER_Y) * lineProgress}
                stroke={accentColor}
                strokeWidth={4}
                strokeDasharray="14 12"
                strokeDashoffset={flowOffset}
                opacity={0.62}
              />
            );
          })}
        </svg>

        <div
          style={{
            position: 'absolute',
            left: CENTER_X,
            top: CENTER_Y,
            width: 250,
            height: 150,
            transform: `translate(-50%, -50%) scale(${0.82 + centerEntrance * 0.18})`,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: 6,
            border: `3px solid ${accentColor}`,
            backgroundColor: primaryColor,
            color: brandOperationsTheme.colors.white,
            boxShadow: '0 18px 44px rgba(11, 31, 58, 0.2)',
            opacity: centerEntrance,
            textAlign: 'center',
          }}
        >
          <div style={{fontSize: 22, opacity: 0.72, marginBottom: 9}}>
            {definitionSceneData.centerEyebrow}
          </div>
          <div style={{fontSize: 34, fontWeight: 800, lineHeight: 1.2}}>
            {definitionSceneData.centerTitle}
          </div>
        </div>

        {RESOURCE_NODES.map((node, index) => {
          const position = getNodePosition(node.angle);
          const nodeEntrance = spring({
            frame: designFrame - 34 - index * 16,
            fps,
            config: {damping: 18, stiffness: 145, mass: 0.75},
          });
          const pulse = interpolate(
            (designFrame + index * 13) % 90,
            [0, 45, 90],
            [0.75, 1, 0.75],
          );

          return (
            <div
              key={node.id}
              style={{
                position: 'absolute',
                left: position.x,
                top: position.y,
                width: node.label.length > 4 ? 190 : 150,
                height: 84,
                transform: `translate(-50%, -50%) scale(${nodeEntrance})`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: `2px solid ${accentColor}`,
                borderRadius: 6,
                color: primaryColor,
                backgroundColor: brandOperationsTheme.colors.white,
                boxShadow: `0 10px 28px rgba(47, 128, 237, ${0.08 * pulse})`,
                fontSize: 25,
                fontWeight: 750,
                opacity: nodeEntrance,
                textAlign: 'center',
              }}
            >
              {node.label}
            </div>
          );
        })}
      </div>

      <div
        style={{
          width: RESOURCE_NETWORK_LAYOUT.panelWidth,
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <div
          style={{
            color: brandOperationsTheme.colors.muted,
            fontSize: 21,
            fontWeight: 700,
            marginBottom: 4,
          }}
        >
          {definitionSceneData.decisionListHeading}
        </div>
        {RESOURCE_DECISIONS.map((decision) => {
          const revealAtFrame = resolveSceneCue(
            decision.revealAtRatio,
            durationInFrames,
          );
          const visible = frame >= revealAtFrame;
          const isActive = activeDecision?.state === decision.state;
          const color = getDecisionColor(
            decision.tone,
            primaryColor,
            accentColor,
            riskColor,
          );
          const entrance = interpolate(
            frame - revealAtFrame,
            [0, 18],
            [0, 1],
            {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
          );

          return (
            <div
              key={decision.state}
              style={{
                height: 104,
                padding: '18px 22px',
                boxSizing: 'border-box',
                borderLeft: `7px solid ${visible ? color : brandOperationsTheme.colors.line}`,
                borderTop: `1px solid ${brandOperationsTheme.colors.line}`,
                borderRight: `1px solid ${brandOperationsTheme.colors.line}`,
                borderBottom: `1px solid ${brandOperationsTheme.colors.line}`,
                borderRadius: 5,
                backgroundColor: brandOperationsTheme.colors.white,
                opacity: visible ? 0.58 + entrance * 0.42 : 0.28,
                transform: `translateX(${visible ? (1 - entrance) * 18 : 0}px)`,
                boxShadow: isActive
                  ? `0 10px 30px rgba(11, 31, 58, 0.14)`
                  : 'none',
              }}
            >
              <div
                style={{
                  color: visible ? color : brandOperationsTheme.colors.muted,
                  fontSize: 27,
                  fontWeight: 850,
                  letterSpacing: 0,
                }}
              >
                {decision.state}
              </div>
              <div
                style={{
                  color: brandOperationsTheme.colors.muted,
                  fontSize: 18,
                  fontWeight: 600,
                  marginTop: 6,
                }}
              >
                {decision.label}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
