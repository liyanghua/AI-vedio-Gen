import {describe, expect, it} from 'vitest';
import {
  AUTHORIZATION_LADDER_LAYOUT,
  AUTHORIZATION_TRANSITION_FRAMES,
  getAuthorizationCardContentMetrics,
  getAuthorizationBoundaryGeometry,
  getAuthorizationLevelTone,
  getAuthorizationMembershipTransfers,
  getAuthorizationState,
  getAuthorizationVisualState,
} from './AuthorizationLadder';
import {
  AUTHORIZATION_ACTIONS,
  AUTHORIZATION_LEVELS,
  AUTHORIZATION_REFERENCE_DURATION,
  authorizationSceneData,
} from '../sceneData';
import {brandOperationsSceneCopy} from '../content';
import {resolveSceneCue} from '../cues';
import {brandOperationsTheme} from '../theme';

describe('authorization ladder', () => {
  it('binds concrete actions to all three approved decision levels', () => {
    expect(AUTHORIZATION_LEVELS.map(({label}) => label)).toEqual([
      '自动执行',
      '联合审批',
      '品牌决策',
    ]);
    expect(
      AUTHORIZATION_ACTIONS.map(({id, label, policy}) => ({id, label, policy})),
    ).toEqual([
      {
        id: 'budget-adjustment',
        label: '小幅预算调节',
        policy: 'threshold-dynamic',
      },
      {
        id: 'material-toggle',
        label: '素材启停',
        policy: 'always-automatic',
      },
      {
        id: 'anomaly-stop',
        label: '异常止损',
        policy: 'always-automatic',
      },
      {
        id: 'low-risk-playbook',
        label: '同类低风险策略复用',
        policy: 'expansion-eligible',
      },
      {id: 'price-change', label: '价格变化', policy: 'always-joint'},
      {
        id: 'hero-product',
        label: '主推商品调整',
        policy: 'always-joint',
      },
      {
        id: 'cross-budget-migration',
        label: '跨预算池迁移',
        policy: 'always-joint',
      },
      {id: 'brand-positioning', label: '品牌定位', policy: 'always-brand'},
      {
        id: 'core-pricing',
        label: '核心价格体系',
        policy: 'always-brand',
      },
      {id: 'total-budget', label: '总预算', policy: 'always-brand'},
    ]);
  });

  it('uses blue for regular authority, green only for stable expansion, and orange only for risk contraction', () => {
    expect(getAuthorizationLevelTone('automatic', 'baseline')).toBe('primary');
    expect(getAuthorizationLevelTone('joint', 'baseline')).toBe('primary');
    expect(getAuthorizationLevelTone('automatic', 'expanding')).toBe(
      'positive',
    );
    expect(getAuthorizationLevelTone('joint', 'expanding')).toBe('primary');
    expect(getAuthorizationLevelTone('automatic', 'contracting')).toBe(
      'risk',
    );
    expect(getAuthorizationLevelTone('joint', 'contracting')).toBe('primary');
  });

  it('expands after stable results and contracts after drift or risk', () => {
    const expansionFrame = resolveSceneCue(
      authorizationSceneData.cues.expansion,
      AUTHORIZATION_REFERENCE_DURATION,
    );
    const contractionFrame = resolveSceneCue(
      authorizationSceneData.cues.contraction,
      AUTHORIZATION_REFERENCE_DURATION,
    );

    expect(getAuthorizationState(expansionFrame - 1).phase).toBe('baseline');
    expect(getAuthorizationState(expansionFrame).phase).toBe('expanding');
    expect(getAuthorizationState(contractionFrame).phase).toBe('contracting');
  });

  it('scales expansion and contraction cues with scene duration', () => {
    const doubledDuration = AUTHORIZATION_REFERENCE_DURATION * 2;
    const expansionFrame = resolveSceneCue(
      authorizationSceneData.cues.expansion,
      doubledDuration,
    );
    const contractionFrame = resolveSceneCue(
      authorizationSceneData.cues.contraction,
      doubledDuration,
    );

    expect(getAuthorizationState(expansionFrame - 1, doubledDuration).phase).toBe(
      'baseline',
    );
    expect(getAuthorizationState(expansionFrame, doubledDuration).phase).toBe(
      'expanding',
    );
    expect(getAuthorizationState(contractionFrame, doubledDuration).phase).toBe(
      'contracting',
    );
  });

  it('applies exact membership policy without promoting unconditional joint decisions', () => {
    const baseline = getAuthorizationState(0).actionsByLevel;
    const expanding = getAuthorizationState(
      resolveSceneCue(
        authorizationSceneData.cues.expansion,
        AUTHORIZATION_REFERENCE_DURATION,
      ),
    ).actionsByLevel;
    const contracting = getAuthorizationState(
      resolveSceneCue(
        authorizationSceneData.cues.contraction,
        AUTHORIZATION_REFERENCE_DURATION,
      ),
    ).actionsByLevel;

    const ids = (actions: readonly {id: string}[]) =>
      actions.map((action) => action.id);

    expect(ids(baseline.automatic)).toEqual([
      'budget-adjustment',
      'material-toggle',
      'anomaly-stop',
    ]);
    expect(ids(expanding.automatic)).toEqual([
      'budget-adjustment',
      'material-toggle',
      'anomaly-stop',
      'low-risk-playbook',
    ]);
    expect(ids(contracting.automatic)).toEqual([
      'material-toggle',
      'anomaly-stop',
    ]);
    expect(ids(baseline.joint)).toEqual([
      'low-risk-playbook',
      'price-change',
      'hero-product',
      'cross-budget-migration',
    ]);
    expect(ids(expanding.joint)).toEqual([
      'price-change',
      'hero-product',
      'cross-budget-migration',
    ]);
    expect(ids(contracting.joint)).toEqual([
      'budget-adjustment',
      'low-risk-playbook',
      'price-change',
      'hero-product',
      'cross-budget-migration',
    ]);
    expect(ids(expanding.brand)).toEqual(ids(baseline.brand));
    expect(ids(contracting.brand)).toEqual(ids(baseline.brand));
    expect(
      ids(expanding.automatic).includes('cross-budget-migration'),
    ).toBe(false);
  });

  it('expands and shrinks the rendered automatic-scope boundary geometry', () => {
    const baseline = getAuthorizationBoundaryGeometry('baseline');
    const expanding = getAuthorizationBoundaryGeometry('expanding');
    const contracting = getAuthorizationBoundaryGeometry('contracting');

    expect(expanding.width).toBeGreaterThan(baseline.width);
    expect(contracting.width).toBeLessThan(baseline.width);
    expect(expanding.left).toBe(baseline.left);
    expect(contracting.left).toBe(baseline.left);
  });

  it('interpolates the boundary and moved chip through expansion frames', () => {
    const expansionFrame = resolveSceneCue(
      authorizationSceneData.cues.expansion,
      AUTHORIZATION_REFERENCE_DURATION,
    );
    const halfway = getAuthorizationVisualState(
      expansionFrame + AUTHORIZATION_TRANSITION_FRAMES / 2,
    );
    const baselineWidth = getAuthorizationBoundaryGeometry('baseline').width;
    const expandedWidth = getAuthorizationBoundaryGeometry('expanding').width;

    expect(halfway.boundary.width).toBeGreaterThan(baselineWidth);
    expect(halfway.boundary.width).toBeLessThan(expandedWidth);
    expect(halfway.transfers).toHaveLength(1);
    expect(halfway.transfers[0]).toEqual(
      expect.objectContaining({
        actionId: 'low-risk-playbook',
        fromLevel: 'joint',
        toLevel: 'automatic',
        progress: 0.5,
      }),
    );
    expect(halfway.transfers[0].transferOpacity).toBe(1);
    expect(halfway.transfers[0].left).toBeGreaterThan(
      halfway.transfers[0].toLeft,
    );
    expect(halfway.transfers[0].left).toBeLessThan(
      halfway.transfers[0].fromLeft,
    );
  });

  it('derives both contraction transfers from complete from and to memberships', () => {
    expect(
      getAuthorizationMembershipTransfers('expanding', 'contracting').map(
        ({actionId, fromLevel, toLevel}) => ({
          actionId,
          fromLevel,
          toLevel,
        }),
      ),
    ).toEqual([
      {
        actionId: 'budget-adjustment',
        fromLevel: 'automatic',
        toLevel: 'joint',
      },
      {
        actionId: 'low-risk-playbook',
        fromLevel: 'automatic',
        toLevel: 'joint',
      },
    ]);
  });

  it('interpolates contraction and moves every eligible action back to approval', () => {
    const contractionFrame = resolveSceneCue(
      authorizationSceneData.cues.contraction,
      AUTHORIZATION_REFERENCE_DURATION,
    );
    const halfway = getAuthorizationVisualState(
      contractionFrame + AUTHORIZATION_TRANSITION_FRAMES / 2,
    );
    const expandedWidth = getAuthorizationBoundaryGeometry('expanding').width;
    const contractedWidth = getAuthorizationBoundaryGeometry('contracting').width;

    expect(halfway.boundary.width).toBeLessThan(expandedWidth);
    expect(halfway.boundary.width).toBeGreaterThan(contractedWidth);
    expect(
      halfway.transfers.map((transfer) => transfer.actionId),
    ).toEqual(['budget-adjustment', 'low-risk-playbook']);
    expect(halfway.transfers[0]).toEqual(
      expect.objectContaining({fromLevel: 'automatic', toLevel: 'joint', progress: 0.5}),
    );
    expect(halfway.transfers[0].transferOpacity).toBe(1);
    expect(halfway.transfers[0].left).toBeGreaterThan(
      halfway.transfers[0].fromLeft,
    );
    expect(halfway.transfers[0].left).toBeLessThan(
      halfway.transfers[0].toLeft,
    );
  });

  it('crossfades source, transfer, and destination without gaps or full duplicates', () => {
    const expansionFrame = resolveSceneCue(
      authorizationSceneData.cues.expansion,
      AUTHORIZATION_REFERENCE_DURATION,
    );
    const checkpoints = [
      [0, 1, 0, 0],
      [AUTHORIZATION_TRANSITION_FRAMES / 2, 0, 1, 0],
      [AUTHORIZATION_TRANSITION_FRAMES, 0, 0, 1],
    ] as const;

    for (const [offset, expectedSource, expectedTransfer, expectedDestination] of checkpoints) {
      const transfer = getAuthorizationVisualState(expansionFrame + offset)
        .transfers[0];
      expect(transfer.sourceOpacity).toBe(expectedSource);
      expect(transfer.transferOpacity).toBe(expectedTransfer);
      expect(transfer.destinationOpacity).toBe(expectedDestination);
      expect(
        transfer.sourceOpacity +
          transfer.transferOpacity +
          transfer.destinationOpacity,
      ).toBeCloseTo(1, 6);
      expect(
        transfer.sourceOpacity === 1 && transfer.destinationOpacity === 1,
      ).toBe(false);
    }
  });

  it('fits every phase and authorization card using compact action rows', () => {
    for (const phase of ['baseline', 'expanding', 'contracting'] as const) {
      const actionsByLevel = getAuthorizationState(
        phase === 'baseline'
          ? 0
          : resolveSceneCue(
              phase === 'expanding'
                ? authorizationSceneData.cues.expansion
                : authorizationSceneData.cues.contraction,
              AUTHORIZATION_REFERENCE_DURATION,
            ),
      ).actionsByLevel;

      for (const level of AUTHORIZATION_LEVELS) {
        const metrics = getAuthorizationCardContentMetrics(
          actionsByLevel[level.id].length,
        );
        expect(metrics.rows).toBe(
          Math.ceil(actionsByLevel[level.id].length / metrics.columns),
        );
        expect(metrics.totalHeight).toBeLessThanOrEqual(
          AUTHORIZATION_LADDER_LAYOUT.cardHeight,
        );
      }
    }
  });

  it('derives every S07 visible payload from the centralized content copy', () => {
    expect(authorizationSceneData.sourceCopy).toBe(
      brandOperationsSceneCopy.S07,
    );
    expect(authorizationSceneData.heading).toBe(
      brandOperationsSceneCopy.S07.screenText,
    );
    expect(authorizationSceneData.subtitles).toBe(
      brandOperationsSceneCopy.S07.subtitles,
    );
  });

  it('fits inside the production safe area above centralized subtitles', () => {
    const safeWidth = 1920 - brandOperationsTheme.safeArea.horizontal * 2;
    const safeHeight =
      1080 -
      brandOperationsTheme.safeArea.top -
      brandOperationsTheme.safeArea.bottom;
    expect(AUTHORIZATION_LADDER_LAYOUT.width).toBeLessThanOrEqual(safeWidth);
    expect(
      AUTHORIZATION_LADDER_LAYOUT.sceneTopPadding +
        AUTHORIZATION_LADDER_LAYOUT.headingHeight +
        AUTHORIZATION_LADDER_LAYOUT.headingMarginBottom +
        AUTHORIZATION_LADDER_LAYOUT.height,
    ).toBeLessThanOrEqual(
      safeHeight - AUTHORIZATION_LADDER_LAYOUT.subtitleClearance,
    );
  });
});
