import { createHash } from "node:crypto";
import { WorkbenchCoreError } from "./errors";

const canonicalJson = (
  value: unknown,
  ancestors = new Set<object>(),
): string => {
  if (
    value === null ||
    typeof value === "boolean" ||
    typeof value === "string"
  ) {
    return JSON.stringify(value);
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value))
      throw new TypeError("Only finite JSON numbers can be hashed.");
    return JSON.stringify(value);
  }
  if (typeof value !== "object") {
    throw new TypeError(
      "Planning bundle hash input must contain only JSON values.",
    );
  }
  if (ancestors.has(value))
    throw new TypeError("Planning bundle hash input must not be cyclic.");
  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      return `[${value.map((item) => canonicalJson(item, ancestors)).join(",")}]`;
    }
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new TypeError(
        "Planning bundle hash input must contain plain JSON objects.",
      );
    }
    return `{${Object.keys(value)
      .sort()
      .map(
        (key) =>
          `${JSON.stringify(key)}:${canonicalJson((value as Record<string, unknown>)[key], ancestors)}`,
      )
      .join(",")}}`;
  } finally {
    ancestors.delete(value);
  }
};

export const hashPlanningBundle = (bundle: unknown): string =>
  createHash("sha256").update(canonicalJson(bundle)).digest("hex");

export const assertExpectedHash = (
  expectedHash: string,
  currentHash: string,
): string => {
  if (expectedHash !== currentHash) {
    throw new WorkbenchCoreError(
      "HASH_CONFLICT",
      `Planning bundle hash conflict: expected ${expectedHash}, current ${currentHash}.`,
    );
  }
  return currentHash;
};
