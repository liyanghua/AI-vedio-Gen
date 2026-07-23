import {
  projectStatuses,
  workbenchActions,
  type ProjectStatus,
  type WorkbenchAction,
} from "../../shared";
import { WorkbenchCoreError } from "./errors";

interface ActionRule {
  from: ProjectStatus;
  statusPath: readonly ProjectStatus[];
  confirmationRequired: boolean;
}

export const ACTION_RULES: Record<WorkbenchAction, ActionRule> = {
  "plan-ready": {
    from: "ingested",
    statusPath: ["planned", "awaiting_approval"],
    confirmationRequired: false,
  },
  approve: {
    from: "awaiting_approval",
    statusPath: ["approved"],
    confirmationRequired: true,
  },
  "approve-preview": {
    from: "awaiting_preview_approval",
    statusPath: ["qc_passed"],
    confirmationRequired: true,
  },
  assets: {
    from: "approved",
    statusPath: ["assets_ready"],
    confirmationRequired: true,
  },
  "regenerate-images": {
    from: "approved",
    statusPath: ["assets_ready"],
    confirmationRequired: true,
  },
  preview: {
    from: "assets_ready",
    statusPath: ["preview_ready", "technical_qc_passed", "awaiting_preview_approval"],
    confirmationRequired: false,
  },
  final: {
    from: "qc_passed",
    statusPath: ["final_ready"],
    confirmationRequired: true,
  },
};

export const assertStateTransition = (
  current: ProjectStatus,
  next: ProjectStatus,
): ProjectStatus => {
  // Projects created before the preview approval gate may still be promoted
  // directly from preview_ready to qc_passed. New runs use the explicit
  // technical_qc_passed -> awaiting_preview_approval path above.
  const legacyPreviewCompletion = current === "preview_ready" && next === "qc_passed";
  if (!legacyPreviewCompletion && projectStatuses.indexOf(next) !== projectStatuses.indexOf(current) + 1) {
    throw new WorkbenchCoreError(
      "INVALID_ACTION_STATE",
      `Invalid state transition: ${current} -> ${next}.`,
    );
  }
  return next;
};

export const applyActionTransition = (
  current: ProjectStatus,
  action: WorkbenchAction,
): {
  status: ProjectStatus;
  statusPath: ProjectStatus[];
  confirmationRequired: boolean;
} => {
  const rule = ACTION_RULES[action];
  if (rule.from !== current) {
    throw new WorkbenchCoreError(
      "INVALID_ACTION_STATE",
      `Action ${action} is not allowed from state ${current}.`,
    );
  }
  let state = current;
  for (const next of rule.statusPath)
    state = assertStateTransition(state, next);
  return {
    status: state,
    statusPath: [...rule.statusPath],
    confirmationRequired: rule.confirmationRequired,
  };
};

export const getAvailableActions = (status: ProjectStatus): WorkbenchAction[] =>
  workbenchActions.filter((action) => ACTION_RULES[action].from === status);
