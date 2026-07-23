export type WorkbenchCoreErrorCode =
  | "INVALID_PATH"
  | "INVALID_BEAT_IDS"
  | "UNKNOWN_BEAT"
  | "IMAGE_REQUEST_MISSING"
  | "HASH_CONFLICT"
  | "CONFIRMATION_INVALID"
  | "CONFIRMATION_REQUIRED"
  | "CONFIRMATION_EXPIRED"
  | "CONFIRMATION_USED"
  | "PREVIEW_REVIEW_REQUIRED"
  | "INVALID_ACTION_STATE";

export class WorkbenchCoreError extends Error {
  public readonly code: WorkbenchCoreErrorCode;

  public constructor(code: WorkbenchCoreErrorCode, message: string) {
    super(message);
    this.name = "WorkbenchCoreError";
    this.code = code;
  }
}
