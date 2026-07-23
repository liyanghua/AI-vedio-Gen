import {interpolate} from 'remotion';
import {resolveSceneCue} from '../cues';
import {
  AUTHORIZATION_ACTIONS,
  AUTHORIZATION_LEVELS,
  AUTHORIZATION_REFERENCE_DURATION,
  authorizationSceneData,
  type AuthorizationActionData,
  type AuthorizationActionId,
  type AuthorizationLevelId,
  type AuthorizationPhase,
  type AuthorizationTone,
} from '../sceneData';
import {brandOperationsTheme} from '../theme';
import {SUBTITLE_LAYOUT} from './Subtitle';

export const AUTHORIZATION_LADDER_LAYOUT = {
  width: 1640,
  height: 555,
  sceneTopPadding: 38,
  headingHeight: 70,
  headingMarginBottom: 18,
  subtitleClearance: SUBTITLE_LAYOUT.requiredClearance,
  cardWidth: 490,
  cardHeight: 372,
  cardGap: 38,
} as const;

export const AUTHORIZATION_TRANSITION_FRAMES = 48;

export const AUTHORIZATION_CARD_CONTENT_LAYOUT = {
  columns: 2,
  verticalPadding: 52,
  headerHeight: 112,
  chipHeight: 50,
  rowGap: 8,
  columnGap: 10,
} as const;

export const getAuthorizationCardContentMetrics = (actionCount: number) => {
  const rows = Math.ceil(
    actionCount / AUTHORIZATION_CARD_CONTENT_LAYOUT.columns,
  );
  return {
    columns: AUTHORIZATION_CARD_CONTENT_LAYOUT.columns,
    rows,
    totalHeight:
      AUTHORIZATION_CARD_CONTENT_LAYOUT.verticalPadding +
      AUTHORIZATION_CARD_CONTENT_LAYOUT.headerHeight +
      rows * AUTHORIZATION_CARD_CONTENT_LAYOUT.chipHeight +
      Math.max(0, rows - 1) * AUTHORIZATION_CARD_CONTENT_LAYOUT.rowGap,
  };
};

export type AuthorizationState = {
  phase: AuthorizationPhase;
  visibleLevelIds: readonly AuthorizationLevelId[];
  actionsByLevel: AuthorizationActionSets;
};

export type AuthorizationActionSets = Record<
  AuthorizationLevelId,
  readonly AuthorizationActionData[]
>;

const withPhaseLabel = (
  action: AuthorizationActionData,
  phase: AuthorizationPhase,
): AuthorizationActionData =>
  phase === 'expanding' &&
  action.policy === 'threshold-dynamic' &&
  action.expandedLabel
    ? {...action, label: action.expandedLabel}
    : action;

export const getAuthorizationActionSets = (
  phase: AuthorizationPhase,
): AuthorizationActionSets => {
  const actions = AUTHORIZATION_ACTIONS.map((action) =>
    withPhaseLabel(action, phase),
  );
  const belongsToAutomatic = (action: AuthorizationActionData) =>
    action.policy === 'always-automatic' ||
    (action.policy === 'threshold-dynamic' && phase !== 'contracting') ||
    (action.policy === 'expansion-eligible' && phase === 'expanding');
  const belongsToJoint = (action: AuthorizationActionData) =>
    action.policy === 'always-joint' ||
    (action.policy === 'threshold-dynamic' && phase === 'contracting') ||
    (action.policy === 'expansion-eligible' && phase !== 'expanding');

  return {
    automatic: actions.filter(belongsToAutomatic),
    joint: actions.filter(belongsToJoint),
    brand: actions.filter((action) => action.policy === 'always-brand'),
  };
};

export type AuthorizationBoundaryGeometry = {
  left: number;
  width: number;
};

const AUTHORIZATION_CARDS_LEFT =
  (AUTHORIZATION_LADDER_LAYOUT.width -
    AUTHORIZATION_LADDER_LAYOUT.cardWidth * 3 -
    AUTHORIZATION_LADDER_LAYOUT.cardGap * 2) /
  2;

export const getAuthorizationBoundaryGeometry = (
  phase: AuthorizationPhase,
): AuthorizationBoundaryGeometry => ({
  left: AUTHORIZATION_CARDS_LEFT,
  width:
    phase === 'expanding'
      ? AUTHORIZATION_LADDER_LAYOUT.cardWidth +
        AUTHORIZATION_LADDER_LAYOUT.cardGap +
        AUTHORIZATION_LADDER_LAYOUT.cardWidth * 0.42
      : phase === 'contracting'
        ? AUTHORIZATION_LADDER_LAYOUT.cardWidth * 0.7
        : AUTHORIZATION_LADDER_LAYOUT.cardWidth,
});

export type AuthorizationMembershipTransfer = {
  actionId: AuthorizationActionId;
  fromLevel: AuthorizationLevelId;
  toLevel: AuthorizationLevelId;
};

const findActionLevel = (
  sets: AuthorizationActionSets,
  actionId: AuthorizationActionId,
): AuthorizationLevelId | null =>
  AUTHORIZATION_LEVELS.find((level) =>
    sets[level.id].some((action) => action.id === actionId),
  )?.id ?? null;

export const getAuthorizationMembershipTransfers = (
  fromPhase: AuthorizationPhase,
  toPhase: AuthorizationPhase,
): readonly AuthorizationMembershipTransfer[] => {
  const fromSets = getAuthorizationActionSets(fromPhase);
  const toSets = getAuthorizationActionSets(toPhase);
  const transfers: AuthorizationMembershipTransfer[] = [];

  for (const action of AUTHORIZATION_ACTIONS) {
    const fromLevel = findActionLevel(fromSets, action.id);
    const toLevel = findActionLevel(toSets, action.id);
    if (fromLevel && toLevel && fromLevel !== toLevel) {
      transfers.push({actionId: action.id, fromLevel, toLevel});
    }
  }

  return transfers;
};

export type AuthorizationTransfer = AuthorizationMembershipTransfer & {
  label: string;
  progress: number;
  sourceOpacity: number;
  transferOpacity: number;
  destinationOpacity: number;
  fromLeft: number;
  toLeft: number;
  left: number;
};

export type AuthorizationVisualAction = AuthorizationActionData & {
  opacity: number;
};

export type AuthorizationVisualActionSets = Record<
  AuthorizationLevelId,
  readonly AuthorizationVisualAction[]
>;

export type AuthorizationVisualState = {
  boundary: AuthorizationBoundaryGeometry;
  actionsByLevel: AuthorizationVisualActionSets;
  transfers: readonly AuthorizationTransfer[];
};

const getLevelChipLeft = (levelId: AuthorizationLevelId) => {
  const index = AUTHORIZATION_LEVELS.findIndex((level) => level.id === levelId);
  return (
    AUTHORIZATION_CARDS_LEFT +
    index *
      (AUTHORIZATION_LADDER_LAYOUT.cardWidth +
        AUTHORIZATION_LADDER_LAYOUT.cardGap) +
    86
  );
};

const withOpacity = (
  actions: readonly AuthorizationActionData[],
  opacity: number,
): readonly AuthorizationVisualAction[] =>
  actions.map((action) => ({...action, opacity}));

const buildTransitionCardActions = (
  fromSets: AuthorizationActionSets,
  toSets: AuthorizationActionSets,
  transfers: readonly AuthorizationMembershipTransfer[],
  sourceOpacity: number,
  destinationOpacity: number,
): AuthorizationVisualActionSets => {
  const buildLevel = (
    levelId: AuthorizationLevelId,
  ): readonly AuthorizationVisualAction[] =>
    AUTHORIZATION_ACTIONS.flatMap((catalogAction) => {
      const sourceAction = fromSets[levelId].find(
        (action) => action.id === catalogAction.id,
      );
      const destinationAction = toSets[levelId].find(
        (action) => action.id === catalogAction.id,
      );
      const transfer = transfers.find(
        (candidate) => candidate.actionId === catalogAction.id,
      );
      if (!sourceAction && !destinationAction) {
        return [];
      }
      const action = destinationAction ?? sourceAction!;
      const opacity = !transfer
        ? 1
        : transfer.fromLevel === levelId
          ? sourceOpacity
          : destinationOpacity;
      return [{...action, opacity}];
    });

  return {
    automatic: buildLevel('automatic'),
    joint: buildLevel('joint'),
    brand: buildLevel('brand'),
  };
};

export const getAuthorizationVisualState = (
  frame: number,
  durationInFrames = AUTHORIZATION_REFERENCE_DURATION,
): AuthorizationVisualState => {
  const expansionFrame = resolveSceneCue(
    authorizationSceneData.cues.expansion,
    durationInFrames,
  );
  const contractionFrame = resolveSceneCue(
    authorizationSceneData.cues.contraction,
    durationInFrames,
  );
  const transitionFrames = Math.max(
    1,
    Math.round(
      (AUTHORIZATION_TRANSITION_FRAMES * durationInFrames) /
        AUTHORIZATION_REFERENCE_DURATION,
    ),
  );
  const transition =
    frame >= contractionFrame && frame <= contractionFrame + transitionFrames
      ? {
          fromPhase: 'expanding' as const,
          toPhase: 'contracting' as const,
          startFrame: contractionFrame,
        }
      : frame >= expansionFrame && frame <= expansionFrame + transitionFrames
        ? {
            fromPhase: 'baseline' as const,
            toPhase: 'expanding' as const,
            startFrame: expansionFrame,
          }
        : null;

  if (!transition) {
    const state = getAuthorizationState(frame, durationInFrames);
    return {
      boundary: getAuthorizationBoundaryGeometry(state.phase),
      actionsByLevel: {
        automatic: withOpacity(state.actionsByLevel.automatic, 1),
        joint: withOpacity(state.actionsByLevel.joint, 1),
        brand: withOpacity(state.actionsByLevel.brand, 1),
      },
      transfers: [],
    };
  }

  const progress = interpolate(
    frame,
    [transition.startFrame, transition.startFrame + transitionFrames],
    [0, 1],
    {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
  );
  const fromBoundary = getAuthorizationBoundaryGeometry(transition.fromPhase);
  const toBoundary = getAuthorizationBoundaryGeometry(transition.toPhase);
  const fromSets = getAuthorizationActionSets(transition.fromPhase);
  const toSets = getAuthorizationActionSets(transition.toPhase);
  const membershipTransfers = getAuthorizationMembershipTransfers(
    transition.fromPhase,
    transition.toPhase,
  );
  const sourceOpacity = interpolate(progress, [0, 0.5], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const transferOpacity = interpolate(
    progress,
    [0, 0.5, 1],
    [0, 1, 0],
    {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
  );
  const destinationOpacity = interpolate(progress, [0.5, 1], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return {
    boundary: {
      left: interpolate(progress, [0, 1], [fromBoundary.left, toBoundary.left]),
      width: interpolate(
        progress,
        [0, 1],
        [fromBoundary.width, toBoundary.width],
      ),
    },
    actionsByLevel: buildTransitionCardActions(
      fromSets,
      toSets,
      membershipTransfers,
      sourceOpacity,
      destinationOpacity,
    ),
    transfers: membershipTransfers.map((membershipTransfer) => {
      const fromLeft = getLevelChipLeft(membershipTransfer.fromLevel);
      const toLeft = getLevelChipLeft(membershipTransfer.toLevel);
      const action = toSets[membershipTransfer.toLevel].find(
        (candidate) => candidate.id === membershipTransfer.actionId,
      )!;
      return {
        ...membershipTransfer,
        label: action.label,
        progress,
        sourceOpacity,
        transferOpacity,
        destinationOpacity,
        fromLeft,
        toLeft,
        left: interpolate(progress, [0, 1], [fromLeft, toLeft]),
      };
    }),
  };
};

export const getAuthorizationState = (
  frame: number,
  durationInFrames = AUTHORIZATION_REFERENCE_DURATION,
): AuthorizationState => {
  const expansionFrame = resolveSceneCue(
    authorizationSceneData.cues.expansion,
    durationInFrames,
  );
  const contractionFrame = resolveSceneCue(
    authorizationSceneData.cues.contraction,
    durationInFrames,
  );
  const phase: AuthorizationPhase =
    frame >= contractionFrame
      ? 'contracting'
      : frame >= expansionFrame
        ? 'expanding'
        : 'baseline';

  return {
    phase,
    visibleLevelIds: AUTHORIZATION_LEVELS.filter(
      (level) =>
        frame >= resolveSceneCue(level.revealAtRatio, durationInFrames),
    ).map((level) => level.id),
    actionsByLevel: getAuthorizationActionSets(phase),
  };
};

export const getAuthorizationLevelTone = (
  levelId: AuthorizationLevelId,
  phase: AuthorizationPhase,
): AuthorizationTone => {
  if (levelId !== 'automatic') {
    return 'primary';
  }
  if (phase === 'expanding') {
    return 'positive';
  }
  if (phase === 'contracting') {
    return 'risk';
  }
  return 'primary';
};

type AuthorizationLadderProps = {
  frame: number;
  durationInFrames: number;
  primaryColor: string;
  accentColor: string;
  positiveColor: string;
  riskColor: string;
};

export const AuthorizationLadder = ({
  frame,
  durationInFrames,
  primaryColor,
  accentColor,
  positiveColor,
  riskColor,
}: AuthorizationLadderProps) => {
  const state = getAuthorizationState(frame, durationInFrames);
  const visualState = getAuthorizationVisualState(frame, durationInFrames);
  const toneColor = (tone: AuthorizationTone) =>
    tone === 'positive'
      ? positiveColor
      : tone === 'risk'
        ? riskColor
        : accentColor;
  const statusColor = toneColor(
    state.phase === 'expanding'
      ? 'positive'
      : state.phase === 'contracting'
        ? 'risk'
        : 'primary',
  );
  const boundary = visualState.boundary;
  const phaseProgress = interpolate(
    frame,
    [
      state.phase === 'baseline'
        ? 0
        : resolveSceneCue(
            state.phase === 'expanding'
              ? authorizationSceneData.cues.expansion
              : authorizationSceneData.cues.contraction,
            durationInFrames,
          ),
      state.phase === 'baseline'
        ? 24
        : resolveSceneCue(
              state.phase === 'expanding'
                ? authorizationSceneData.cues.expansion
                : authorizationSceneData.cues.contraction,
              durationInFrames,
            ) + 24,
    ],
    [0, 1],
    {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
  );

  return (
    <div
      style={{
        position: 'relative',
        width: AUTHORIZATION_LADDER_LAYOUT.width,
        height: AUTHORIZATION_LADDER_LAYOUT.height,
      }}
    >
      <div
        style={{
          position: 'absolute',
          zIndex: 2,
          left: boundary.left,
          top: 0,
          width: boundary.width,
          height: 430,
          boxSizing: 'border-box',
          border: `4px dashed ${statusColor}`,
          borderRadius: 8,
          opacity: 0.72,
          pointerEvents: 'none',
        }}
      />
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'center',
          gap: AUTHORIZATION_LADDER_LAYOUT.cardGap,
          height: 430,
        }}
      >
        {AUTHORIZATION_LEVELS.map((level, index) => {
          const visible = state.visibleLevelIds.includes(level.id);
          const revealFrame = resolveSceneCue(
            level.revealAtRatio,
            durationInFrames,
          );
          const entrance = interpolate(
            frame,
            [revealFrame, revealFrame + 24],
            [0, 1],
            {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
          );
          const tone = getAuthorizationLevelTone(level.id, state.phase);
          const color = toneColor(tone);

          return (
            <div
              key={level.id}
              style={{
                width: AUTHORIZATION_LADDER_LAYOUT.cardWidth,
                height: AUTHORIZATION_LADDER_LAYOUT.cardHeight,
                marginBottom: index * 24,
                padding: '26px 28px',
                boxSizing: 'border-box',
                border: `3px solid ${visible ? color : brandOperationsTheme.colors.line}`,
                borderTop: `9px solid ${visible ? color : brandOperationsTheme.colors.line}`,
                borderRadius: 6,
                backgroundColor: brandOperationsTheme.colors.white,
                boxShadow: `0 18px 42px rgba(11, 31, 58, ${visible ? 0.12 : 0.04})`,
                opacity: entrance,
                transform: `translateY(${(1 - entrance) * 28}px)`,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'baseline',
                  justifyContent: 'space-between',
                  marginBottom: 8,
                }}
              >
                <div style={{color: primaryColor, fontSize: 36, fontWeight: 900}}>
                  {level.label}
                </div>
                <div style={{color, fontSize: 19, fontWeight: 900}}>
                  {level.sequence}
                </div>
              </div>
              <div
                style={{
                  color,
                  fontSize: 18,
                  fontWeight: 750,
                  marginBottom: 20,
                }}
              >
                {level.owner}
              </div>
              <div
                style={{
                  height: 2,
                  backgroundColor: brandOperationsTheme.colors.line,
                  marginBottom: 16,
                }}
              />
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: `repeat(${AUTHORIZATION_CARD_CONTENT_LAYOUT.columns}, minmax(0, 1fr))`,
                  gap: `${AUTHORIZATION_CARD_CONTENT_LAYOUT.rowGap}px ${AUTHORIZATION_CARD_CONTENT_LAYOUT.columnGap}px`,
                }}
              >
                {visualState.actionsByLevel[level.id].map((action) => (
                  <div
                    key={action.id}
                    style={{
                      height: AUTHORIZATION_CARD_CONTENT_LAYOUT.chipHeight,
                      display: 'flex',
                      alignItems: 'center',
                      padding: '5px 10px',
                      boxSizing: 'border-box',
                      borderLeft: `5px solid ${color}`,
                      color: primaryColor,
                      backgroundColor: brandOperationsTheme.colors.surface,
                      fontSize: 17,
                      fontWeight: 700,
                      lineHeight: 1.25,
                      opacity: action.opacity,
                    }}
                  >
                    {action.label}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      {visualState.transfers.map((transfer, index) => (
        <div
          key={transfer.actionId}
          style={{
            position: 'absolute',
            zIndex: 4,
            left: transfer.left,
            top: 238 + index * 62,
            width: 318,
            padding: '12px 16px',
            boxSizing: 'border-box',
            border: `3px solid ${statusColor}`,
            borderRadius: 5,
            color: primaryColor,
            backgroundColor: brandOperationsTheme.colors.white,
            boxShadow: '0 14px 34px rgba(11, 31, 58, 0.18)',
            fontSize: 19,
            fontWeight: 800,
            opacity: transfer.transferOpacity,
            transform: `translateY(${-18 * Math.sin(Math.PI * transfer.progress)}px)`,
          }}
        >
          {transfer.label}
        </div>
      ))}
      <div
        style={{
          position: 'absolute',
          left: 40,
          right: 40,
          bottom: 8,
          height: 82,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          border: `3px solid ${statusColor}`,
          borderRadius: 6,
          color: statusColor,
          backgroundColor: brandOperationsTheme.colors.white,
          fontSize: 28,
          fontWeight: 900,
          opacity: phaseProgress,
        }}
      >
        {authorizationSceneData.phaseLabels[state.phase]}
      </div>
    </div>
  );
};
