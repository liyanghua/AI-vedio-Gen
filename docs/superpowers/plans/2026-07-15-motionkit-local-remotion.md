# MotionKit Local Remotion Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:executing-plans. Steps use checkbox syntax for tracking.

**Goal:** Provide a verified local Remotion Studio project with an editable example composition and MP4 render command.

**Architecture:** Remotion registers one typed composition. Pure timeline helpers model animation phases and are tested before the React composition consumes them.

**Tech Stack:** Remotion, React, TypeScript, Zod, Vitest, ESLint

---

## Task 1: Project foundation

- [ ] Create npm, TypeScript, ESLint, Vitest, and Remotion configuration.
- [ ] Install dependencies and lock versions.
- [ ] Verify the empty test harness runs.

## Task 2: Timeline model using TDD

- [ ] Write failing tests for phase and progress calculations.
- [ ] Run tests and verify the expected missing-module failure.
- [ ] Implement the minimal pure timeline helpers.
- [ ] Run tests and verify they pass.

## Task 3: Composition and Studio registration

- [ ] Write failing schema/default tests.
- [ ] Implement props schema and defaults.
- [ ] Build the deterministic `MotionKitIntro` composition.
- [ ] Register the root and composition for Remotion Studio.
- [ ] Verify lint, typecheck, tests, and composition enumeration.

## Task 4: Documentation and end-to-end verification

- [ ] Document local editing, props, assets, and rendering.
- [ ] Render a real MP4.
- [ ] Start Studio and inspect desktop preview plus console output.
- [ ] Run the full verification gate again.
