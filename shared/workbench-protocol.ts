export const WORKBENCH_PROTOCOL_VERSION = 3;
export const WORKBENCH_CONTRACT_VERSION = "2026-07-23.reference-image-workbench-v1";
export const WORKBENCH_BUILD_VERSION = "motionkit-local-1.0.0";

export const REQUIRED_WORKBENCH_CAPABILITIES = [
  "design-tuning",
  "design-tuning-tools-v2",
  "image-regeneration-v1",
  "reference-image-workbench-v1",
] as const;

export const WORKBENCH_CAPABILITIES = [
  ...REQUIRED_WORKBENCH_CAPABILITIES,
  "agent-run-recovery",
  "workbench-issue-handoff",
] as const;
