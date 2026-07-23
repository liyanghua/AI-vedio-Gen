import {interpolate} from 'remotion';
import {resolveSceneCue} from '../cues';
import {
  CASE_EQUATIONS,
  CASE_REFERENCE_DURATION,
  caseSceneData,
  type CaseEquationData,
  type CaseEquationId,
} from '../sceneData';
import {brandOperationsTheme} from '../theme';

export const NUMBER_EQUATION_LAYOUT = {
  width: 1640,
  height: 520,
  equationWidth: 1120,
  decisionWidth: 390,
} as const;

export const CASE_EQUATION_ENTRANCE_FRAMES = 24;

export type CasePresentationState = {
  phase: 'validated' | 'threshold';
  visibleEquationIds: readonly CaseEquationId[];
  decision: 'EXPAND' | 'HOLD / TEST';
};

export const getCasePresentationState = (
  frame: number,
  durationInFrames = CASE_REFERENCE_DURATION,
): CasePresentationState => {
  const phaseTwoFrame = resolveSceneCue(
    caseSceneData.cues.phaseTwo,
    durationInFrames,
  );
  const thresholdFrame = resolveSceneCue(
    caseSceneData.cues.thresholdBreach,
    durationInFrames,
  );

  return {
    phase: frame >= phaseTwoFrame ? 'threshold' : 'validated',
    visibleEquationIds: CASE_EQUATIONS.filter(
      (equation) =>
        frame >= resolveSceneCue(equation.revealAtRatio, durationInFrames),
    ).map((equation) => equation.id),
    decision: frame >= thresholdFrame ? 'HOLD / TEST' : 'EXPAND',
  };
};

type NumberEquationProps = {
  frame: number;
  durationInFrames: number;
  primaryColor: string;
  accentColor: string;
  riskColor: string;
};

const getEquationColor = (
  equation: CaseEquationData,
  accentColor: string,
  riskColor: string,
) =>
  equation.tone === 'risk'
    ? riskColor
    : equation.tone === 'positive'
      ? brandOperationsTheme.colors.positive
      : accentColor;

export const NumberEquation = ({
  frame,
  durationInFrames,
  primaryColor,
  accentColor,
  riskColor,
}: NumberEquationProps) => {
  const state = getCasePresentationState(frame, durationInFrames);
  const phaseEquations = CASE_EQUATIONS.filter(
    (equation) => equation.phase === state.phase,
  );
  const decisionIsRisk = state.decision === 'HOLD / TEST';

  return (
    <div
      style={{
        width: NUMBER_EQUATION_LAYOUT.width,
        height: NUMBER_EQUATION_LAYOUT.height,
        display: 'grid',
        gridTemplateColumns: `${NUMBER_EQUATION_LAYOUT.equationWidth}px ${NUMBER_EQUATION_LAYOUT.decisionWidth}px`,
        gap: 36,
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          gap: 22,
        }}
      >
        {phaseEquations.map((equation) => {
          const revealFrame = resolveSceneCue(
            equation.revealAtRatio,
            durationInFrames,
          );
          const entrance = interpolate(
            frame,
            [revealFrame, revealFrame + CASE_EQUATION_ENTRANCE_FRAMES],
            [0, 1],
            {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
          );
          const visible = state.visibleEquationIds.includes(equation.id);
          const toneColor = getEquationColor(
            equation,
            accentColor,
            riskColor,
          );

          return (
            <div
              key={equation.id}
              style={{
                minHeight: 120,
                display: 'grid',
                gridTemplateColumns: '300px 1fr 120px',
                alignItems: 'center',
                padding: '20px 30px',
                boxSizing: 'border-box',
                border: `3px solid ${visible ? toneColor : brandOperationsTheme.colors.line}`,
                borderLeft: `10px solid ${visible ? toneColor : brandOperationsTheme.colors.line}`,
                borderRadius: 6,
                color: primaryColor,
                backgroundColor: brandOperationsTheme.colors.white,
                boxShadow: '0 14px 34px rgba(11, 31, 58, 0.08)',
                opacity: entrance,
                transform: `translateY(${(1 - entrance) * 18}px)`,
              }}
            >
              <div
                style={{
                  color: brandOperationsTheme.colors.muted,
                  fontSize: 22,
                  fontWeight: 760,
                }}
              >
                {equation.label}
              </div>
              <div style={{fontSize: 46, fontWeight: 900, letterSpacing: 0}}>
                {equation.expression}
              </div>
              <div
                style={{
                  color: toneColor,
                  fontSize: 20,
                  fontWeight: 850,
                  textAlign: 'right',
                }}
              >
                {equation.unit}
              </div>
            </div>
          );
        })}
      </div>

      <div
        style={{
          alignSelf: 'center',
          minHeight: 300,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          padding: '34px 30px',
          boxSizing: 'border-box',
          border: `4px solid ${decisionIsRisk ? riskColor : brandOperationsTheme.colors.positive}`,
          borderRadius: 6,
          color: primaryColor,
          backgroundColor: brandOperationsTheme.colors.white,
          boxShadow: '0 22px 48px rgba(11, 31, 58, 0.12)',
        }}
      >
        <div
          style={{
            color: decisionIsRisk
              ? riskColor
              : brandOperationsTheme.colors.positive,
            fontSize: 20,
            fontWeight: 850,
            marginBottom: 18,
          }}
        >
          {state.phase === 'validated'
            ? caseSceneData.phases.validated
            : caseSceneData.phases.threshold}
        </div>
        <div style={{fontSize: 52, fontWeight: 950, marginBottom: 22}}>
          {state.decision}
        </div>
        <div
          style={{
            color: brandOperationsTheme.colors.muted,
            fontSize: 22,
            fontWeight: 720,
            lineHeight: 1.5,
          }}
        >
          {decisionIsRisk
            ? caseSceneData.decisions.hold
            : caseSceneData.decisions.expand}
        </div>
      </div>
    </div>
  );
};
