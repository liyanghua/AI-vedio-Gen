import {describe, expect, it} from 'vitest';
import {
  CASE_EQUATIONS,
  CASE_REFERENCE_DURATION,
  caseSceneData,
} from '../sceneData';
import {resolveSceneCue} from '../cues';
import {
  CASE_EQUATION_ENTRANCE_FRAMES,
  NUMBER_EQUATION_LAYOUT,
  getCasePresentationState,
} from './NumberEquation';
import {brandOperationsTheme} from '../theme';
import {
  getCaseHeaderPresentation,
  getCaseSubtitleText,
} from '../scenes/CaseScene';

describe('case number equations', () => {
  it('derives the approved equations from numeric source data', () => {
    expect(CASE_EQUATIONS.map((equation) => equation.expression)).toEqual([
      '72 − 38 = 34',
      '34 − 22 = 12',
      '保守下界 8.5',
      '50,000 ÷ 320 = 156.25',
      '156.25 > 138.46',
    ]);
  });

  it('reveals each number sequentially and changes strategy only after the threshold breach', () => {
    for (const [index, equation] of CASE_EQUATIONS.entries()) {
      const frame = resolveSceneCue(
        equation.revealAtRatio,
        CASE_REFERENCE_DURATION,
      );
      expect(
        getCasePresentationState(frame, CASE_REFERENCE_DURATION)
          .visibleEquationIds,
      ).toEqual(CASE_EQUATIONS.slice(0, index + 1).map((item) => item.id));
    }

    const thresholdFrame = resolveSceneCue(
      caseSceneData.cues.thresholdBreach,
      CASE_REFERENCE_DURATION,
    );
    expect(
      getCasePresentationState(thresholdFrame - 1, CASE_REFERENCE_DURATION)
        .decision,
    ).toBe('EXPAND');
    expect(
      getCasePresentationState(thresholdFrame, CASE_REFERENCE_DURATION)
        .decision,
    ).toBe('HOLD / TEST');
  });

  it('switches phases using duration-relative cues and exposes S09 music ducking', () => {
    const phaseTwoFrame = resolveSceneCue(
      caseSceneData.cues.phaseTwo,
      CASE_REFERENCE_DURATION,
    );
    const doubledDuration = CASE_REFERENCE_DURATION * 2;
    const doubledPhaseTwo = resolveSceneCue(
      caseSceneData.cues.phaseTwo,
      doubledDuration,
    );

    expect(
      getCasePresentationState(phaseTwoFrame - 1, CASE_REFERENCE_DURATION)
        .phase,
    ).toBe('validated');
    expect(
      getCasePresentationState(phaseTwoFrame, CASE_REFERENCE_DURATION).phase,
    ).toBe('threshold');
    expect(doubledPhaseTwo).toBe(phaseTwoFrame * 2);
    expect(caseSceneData.musicDuckDb).toBeLessThanOrEqual(-4);
    expect(caseSceneData.musicDuckDb).toBeGreaterThanOrEqual(-6);
  });

  it('keeps HOLD / TEST and its subtitle hidden until the threshold evidence is fully readable', () => {
    const safeLimit = CASE_EQUATIONS.find(
      (equation) => equation.id === 'safe-limit',
    )!;
    const evidenceRevealFrame = resolveSceneCue(
      safeLimit.revealAtRatio,
      CASE_REFERENCE_DURATION,
    );
    const lastFadeFrame = evidenceRevealFrame + CASE_EQUATION_ENTRANCE_FRAMES - 1;
    const firstReadableFrame =
      evidenceRevealFrame + CASE_EQUATION_ENTRANCE_FRAMES;

    expect(
      getCasePresentationState(lastFadeFrame, CASE_REFERENCE_DURATION).decision,
    ).toBe('EXPAND');
    expect(
      getCaseSubtitleText(lastFadeFrame, CASE_REFERENCE_DURATION),
    ).toBe(caseSceneData.subtitles.threshold);
    expect(
      getCasePresentationState(firstReadableFrame, CASE_REFERENCE_DURATION)
        .decision,
    ).toBe('HOLD / TEST');
    expect(
      getCaseSubtitleText(firstReadableFrame, CASE_REFERENCE_DURATION),
    ).toBe(caseSceneData.subtitles.hold);
  });

  it('keeps equations inside the horizontal safe area', () => {
    const safeWidth = 1920 - brandOperationsTheme.safeArea.horizontal * 2;
    expect(NUMBER_EQUATION_LAYOUT.width).toBeLessThanOrEqual(safeWidth);
  });

  it('keeps the example label fully visible from frame zero independent of the heading fade', () => {
    expect(getCaseHeaderPresentation(0, CASE_REFERENCE_DURATION)).toEqual({
      headingOpacity: 0,
      exampleLabelOpacity: 1,
    });
  });
});
