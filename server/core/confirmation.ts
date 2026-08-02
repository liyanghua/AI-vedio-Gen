import { randomBytes } from "node:crypto";
import {
  confirmationProtectedActions,
  type WorkbenchAction,
} from "../../shared";
import { WorkbenchCoreError } from "./errors";
import { validateProjectId } from "./safety";

export const CONFIRMATION_TTL_MS = 5 * 60 * 1_000;

export type ConfirmationAction = WorkbenchAction | "generate-image-candidates" | "apply-image-candidate";

export interface ConfirmationBinding {
  projectId: string;
  action: ConfirmationAction;
  inputHash: string;
  scope?: string;
}

interface StoredConfirmation extends ConfirmationBinding {
  expiresAtMs: number;
}

interface ConfirmationTokenStoreOptions {
  clock?: () => number;
  ttlMs?: number;
}

const protectedActions = new Set<ConfirmationAction>([
  ...confirmationProtectedActions,
  "generate-image-candidates",
  "apply-image-candidate",
]);

const validateBinding = (binding: ConfirmationBinding): ConfirmationBinding => {
  validateProjectId(binding.projectId);
  if (!protectedActions.has(binding.action)) {
    throw new WorkbenchCoreError(
      "CONFIRMATION_INVALID",
      `Action ${binding.action} does not use confirmation tokens.`,
    );
  }
  if (!/^[a-f0-9]{64}$/.test(binding.inputHash)) {
    throw new WorkbenchCoreError(
      "CONFIRMATION_INVALID",
      "Confirmation inputHash must be a SHA-256 hex digest.",
    );
  }
  if (binding.scope !== undefined && !/^[A-Za-z0-9_-]+(?:,[A-Za-z0-9_-]+){0,17}$/u.test(binding.scope)) {
    throw new WorkbenchCoreError("CONFIRMATION_INVALID", "Confirmation scope is invalid.");
  }
  return binding;
};

export class ConfirmationTokenStore {
  private readonly clock: () => number;
  private readonly ttlMs: number;
  private readonly available = new Map<string, StoredConfirmation>();
  private readonly used = new Set<string>();

  public constructor(options: ConfirmationTokenStoreOptions = {}) {
    this.clock = options.clock ?? Date.now;
    this.ttlMs = options.ttlMs ?? CONFIRMATION_TTL_MS;
  }

  public issue(binding: ConfirmationBinding): {
    token: string;
    expiresAt: string;
  } {
    validateBinding(binding);
    const token = randomBytes(32).toString("base64url");
    const expiresAtMs = this.clock() + this.ttlMs;
    this.available.set(token, { ...binding, expiresAtMs });
    return { token, expiresAt: new Date(expiresAtMs).toISOString() };
  }

  public consume(token: string, binding: ConfirmationBinding): true {
    validateBinding(binding);
    if (this.used.has(token)) {
      throw new WorkbenchCoreError(
        "CONFIRMATION_USED",
        "Confirmation token was already used.",
      );
    }
    const stored = this.available.get(token);
    if (!stored) {
      throw new WorkbenchCoreError(
        "CONFIRMATION_INVALID",
        "Confirmation token is invalid.",
      );
    }
    if (this.clock() >= stored.expiresAtMs) {
      this.available.delete(token);
      throw new WorkbenchCoreError(
        "CONFIRMATION_EXPIRED",
        "Confirmation token has expired.",
      );
    }
    if (
      stored.projectId !== binding.projectId ||
      stored.action !== binding.action ||
      stored.inputHash !== binding.inputHash
      || stored.scope !== binding.scope
    ) {
      throw new WorkbenchCoreError(
        "CONFIRMATION_INVALID",
        "Confirmation token binding does not match project, action, and inputHash.",
      );
    }
    this.available.delete(token);
    this.used.add(token);
    return true;
  }
}
