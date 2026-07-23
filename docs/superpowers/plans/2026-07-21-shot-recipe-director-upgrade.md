# Shot Recipe Director Upgrade Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development if execution policy allows subagents; otherwise use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement DirectorSpec V2, an 18-recipe bounded registry, deterministic MotionProgram rendering, explainable Agent recommendations, Review Desk recipe replacement, quality gates, and the `agent-report-01-r9` A/B preview.

**Architecture:** PlanningBundle V2 remains the content source. DirectorSpec V2 stores only selected recipe IDs, bounded parameters, semantic anchor bindings, transitions, and sound intent. A local registry compiles those inputs plus measured narration timing into an immutable MotionProgram V2 consumed by generic Remotion track renderers; the server and Workbench expose recommendations and draft editing without allowing executable project data.

**Tech Stack:** TypeScript 5.9, Zod 4, React 19, Remotion 4.0.490, Fastify 5, Pi Agent, Vitest, Testing Library, Playwright, FFmpeg/FFprobe.

**Repository constraint:** This directory is not a Git repository. Do not initialize Git and do not add commit/PR steps. Replace commit checkpoints with the listed test and artifact verification checkpoints.

**Normative references:**

- `docs/superpowers/specs/2026-07-21-shot-recipe-director-design.md`
- `docs/shot-recipe-catalog.md`
- `docs/shot-recipe-renderer-contract.md`
- `docs/shot-recipe-agent-selection.md`
- `docs/shot-recipe-quality-gates.md`
- `docs/shot-recipe-review-workspace.md`

---

## Chunk 1: Contracts, Registry, Selection And Compiler

### Task 1: Add DirectorSpec V2 and recipe contracts

**Files:**

- Create: `src/ResearchVideo/director-v2.ts`
- Create: `src/ResearchVideo/recipes/contracts.ts`
- Modify: `src/ResearchVideo/schema.ts`
- Modify: `shared/contracts.ts`
- Modify: `shared/index.ts`
- Test: `src/ResearchVideo/director-v2.test.ts`
- Test: `shared/director-contracts.test.ts`

- [ ] **Step 1: Write failing schema tests**

Cover DirectorSpec V1 acceptance, DirectorSpec V2 parsing, strict unknown-field rejection, SHA-256 planning binding, registry version, unique Beat coverage, bounded phase overrides, semantic anchor IDs, transition bindings, and rejection of URL/CSS/JSX/component-path/expression fields.

- [ ] **Step 2: Run the focused tests and confirm failure**

Run:

```bash
npm test -- --run src/ResearchVideo/director-v2.test.ts shared/director-contracts.test.ts
```

Expected: failures for missing V2 schemas and union contracts while existing V1 assertions remain green.

- [ ] **Step 3: Implement strict public contracts**

Define `directorSpecV2Schema`, `recipeBindingSchema`, `transitionRecipeBindingSchema`, `recipeRecommendationSchema`, `recipeRecommendationsArtifactSchema`, `motionProgramV2Schema`, and their inferred types. Keep `directorSpecSchema` V1 exported unchanged; expose `directorSpecAnyVersionSchema` for loaders.

Use discriminated parameter schemas keyed by `recipeId`; do not use `z.record(string, unknown)` for persisted recipe parameters. Limit IDs to the existing safe ID pattern and project-relative asset identifiers.

- [ ] **Step 4: Add compatibility validation**

Implement `validateDirectorSpecV2(planning, director, registry)` with issue codes from the architecture spec. Validate Beat order, anchor slots, Scene kind, duration, phase coverage, continuity adjacency, adjacent family diversity, usage limits, sound IDs, and planning Hash.

- [ ] **Step 5: Run schema tests**

Run the focused command again. Expected: all tests pass with V1 behavior unchanged.

### Task 2: Build the versioned 18-recipe registry

**Files:**

- Create: `src/ResearchVideo/recipes/definitions/editorial.ts`
- Create: `src/ResearchVideo/recipes/definitions/modular.ts`
- Create: `src/ResearchVideo/recipes/definitions/flow.ts`
- Create: `src/ResearchVideo/recipes/definitions/quantitative.ts`
- Create: `src/ResearchVideo/recipes/definitions/spatial.ts`
- Create: `src/ResearchVideo/recipes/definitions/transitions.ts`
- Create: `src/ResearchVideo/recipes/registry.ts`
- Test: `src/ResearchVideo/recipes/registry.test.ts`

- [ ] **Step 1: Write the registry invariant tests**

Assert exactly 18 unique IDs, 16 Beat recipes, 2 transitions, version 1 for every recipe, the six documented families, exact parameter defaults/ranges, valid fallback targets, two QA ratios, local fixture IDs, attribution references, and no network/media/code fields.

- [ ] **Step 2: Verify the tests fail**

```bash
npm test -- --run src/ResearchVideo/recipes/registry.test.ts
```

- [ ] **Step 3: Implement recipe definitions from the catalog**

Each definition must be immutable and contain metadata plus a compiler function that returns declarative track intents. Group by family to keep files focused. Use the exact parameter bounds in `docs/shot-recipe-catalog.md`; do not import Shotcraft TSX or assets.

- [ ] **Step 4: Implement registry lookup and compatibility filtering**

Expose `getRecipe`, `listRecipes`, `getCompatibleRecipes`, `getRegistryVersion`, and `validateRegistry`. Registry initialization must fail in tests if IDs, fallbacks, schemas, fixture IDs, or attribution are invalid.

- [ ] **Step 5: Run registry and Director tests**

```bash
npm test -- --run src/ResearchVideo/recipes/registry.test.ts src/ResearchVideo/director-v2.test.ts
```

Expected: 18 recipes and all contract invariants pass.

### Task 3: Implement explainable top-three selection

**Files:**

- Create: `src/ResearchVideo/recipes/selection.ts`
- Test: `src/ResearchVideo/recipes/selection.test.ts`
- Modify: `shared/contracts.ts`

- [ ] **Step 1: Write failing selection tests**

Use fixtures for all 11 Scene kinds, missing anchors, 4/8 second boundaries, number/non-number Claims, adjacent family conflicts, three-use limits, low confidence, model unavailability, ties, and only one/two compatible candidates.

- [ ] **Step 2: Confirm failure**

```bash
npm test -- --run src/ResearchVideo/recipes/selection.test.ts
```

- [ ] **Step 3: Implement hard filtering and the 100-point score**

Use fixed weights: semantic 35, purpose 20, energy 15, continuity 15, diversity 10, human feedback 5. Preserve stable tie order. Return three distinct families when available; never duplicate candidates to reach three.

- [ ] **Step 4: Implement deterministic fallback and explanations**

Produce reason/warning arrays, proposed anchor bindings and bounded defaults. If the model layer is unavailable, local selection must remain functional and add `MODEL_RECOMMENDATION_UNAVAILABLE`; below 65 add `LOW_RECIPE_CONFIDENCE`.

- [ ] **Step 5: Run focused tests**

Expected: deterministic repeated output, illegal numeric/anchor recipes filtered, and adjacent family rules enforced.

### Task 4: Compile MotionProgram V2

**Files:**

- Create: `src/ResearchVideo/recipes/compiler.ts`
- Create: `src/ResearchVideo/recipes/compiler.test.ts`
- Modify: `src/ResearchVideo/director.ts`
- Modify: `scripts/lib/canonical-json-hash.mjs`

- [ ] **Step 1: Write failing compiler tests**

Cover four ordered phases, measured narration timing, all six track types, camera bounds, fixed seeds, transition overlap, QA frames, four semantic states, static-gap calculation, stale Hash rejection, and byte-equivalent canonical output from repeated compilation.

- [ ] **Step 2: Confirm failure**

```bash
npm test -- --run src/ResearchVideo/recipes/compiler.test.ts
```

- [ ] **Step 3: Implement the compiler pipeline**

Resolve anchors first, allocate phases from measured Beat frames, compile recipe intents to anchor/camera/overlay/path/sound/transition tracks, compute QA frames and normalized inputs, then hash canonical JSON. Reject non-finite values and any track outside its Beat.

- [ ] **Step 4: Preserve V1 compilation**

Leave `compileDirectedTimeline` behavior unchanged for DirectorSpec V1. Add explicit version dispatch; never reinterpret V1 Motion Cues as V2 recipes.

- [ ] **Step 5: Run Chunk 1 tests and typecheck**

```bash
npm test -- --run src/ResearchVideo/director-v2.test.ts src/ResearchVideo/recipes
npm run typecheck
```

Expected: all focused tests and typecheck pass.

---

## Chunk 2: Renderer And Quality Gates

### Task 5: Expose semantic anchors through a motion provider

**Files:**

- Create: `src/ResearchVideo/motion/AnchorMotionProvider.tsx`
- Create: `src/ResearchVideo/motion/tracks.tsx`
- Create: `src/ResearchVideo/motion/transitions.tsx`
- Modify: `src/ResearchVideo/primitives.tsx`
- Modify: `src/ResearchVideo/scenes.tsx`
- Test: `src/ResearchVideo/motion/AnchorMotionProvider.test.tsx`

- [ ] **Step 1: Write failing anchor tests**

For every Scene kind, assert stable anchor descriptors, unique IDs, roles, text-bearing flags and safe camera focus. Assert cards, nodes, steps, layers, series and milestones match VisualData order.

- [ ] **Step 2: Confirm failure**

```bash
npm test -- --run src/ResearchVideo/motion/AnchorMotionProvider.test.tsx
```

- [ ] **Step 3: Implement provider-backed primitives**

Replace ad hoc selector targeting with provider registration. Scene components keep their existing layout and V1 `data-director-anchor` compatibility, while V2 consumes typed handles. No project-supplied selector is accepted.

- [ ] **Step 4: Implement generic track renderers**

Render bounded anchor transforms, camera transforms, overlays, paths and transitions from MotionProgram only. Keep subtitles in canvas coordinates and preserve existing audio behavior.

- [ ] **Step 5: Run anchor and existing ResearchVideo tests**

```bash
npm test -- --run src/ResearchVideo/motion src/ResearchVideo/ResearchVideo.test.tsx src/ResearchVideo/layout.test.ts
```

### Task 6: Add V2 Directed Renderer and recipe fixtures

**Files:**

- Create: `src/ResearchVideo/recipes/fixtures.ts`
- Create: `src/ResearchVideo/DirectedResearchVideoV2.tsx`
- Create: `src/ResearchVideo/DirectedResearchVideoV2.test.tsx`
- Modify: `src/ResearchVideo/ResearchVideo.tsx`
- Modify: `src/ResearchVideo/schema.ts`

- [ ] **Step 1: Write failing renderer tests**

Render representative fixtures from all families. Assert version dispatch, four phase states, deterministic frames, transition handoff, contextual subtitles, sound timing, and fallback-free valid rendering. Assert V1 and undirected snapshots remain unchanged.

- [ ] **Step 2: Confirm failure**

```bash
npm test -- --run src/ResearchVideo/DirectedResearchVideoV2.test.tsx
```

- [ ] **Step 3: Implement V2 dispatch**

`ResearchVideo` must select the V2 renderer only when DirectorSpec V2 and MotionProgram V2 both exist and all input Hashes match. V1 continues through the current renderer; missing/stale V2 inputs throw a safe validation error before render.

- [ ] **Step 4: Add local loop fixtures**

Fixtures use fictional neutral content, local fonts and no network/media assets. Expose a composition/preview entry that can render each recipe loop and its two QA frames without changing production project data.

- [ ] **Step 5: Run renderer tests and compositions**

```bash
npm test -- --run src/ResearchVideo/DirectedResearchVideoV2.test.tsx src/ResearchVideo/ResearchVideo.test.tsx
npm run compositions
```

### Task 7: Implement recipe quality analysis and render integration

**Files:**

- Create: `src/ResearchVideo/recipes/quality.ts`
- Test: `src/ResearchVideo/recipes/quality.test.ts`
- Modify: `scripts/lib/research-video-quality.mjs`
- Modify: `scripts/lib/research-video-quality.test.mjs`
- Modify: `scripts/lib/research-video-render.mjs`
- Modify: `scripts/lib/research-video-render.test.mjs`

- [ ] **Step 1: Write failing quality tests**

Cover compatibility, 100% cue binding, four states, static gaps, camera bounds, text-safe-area issues, adjacent family repetition, transition coverage, QA frame placement, 1% ROI change warning/blocking behavior and preview invalidation.

- [ ] **Step 2: Confirm failure**

```bash
npm test -- --run src/ResearchVideo/recipes/quality.test.ts scripts/lib/research-video-quality.test.mjs scripts/lib/research-video-render.test.mjs
```

- [ ] **Step 3: Implement semantic and pixel checks**

Use MotionProgram state boundaries as the primary state test. Add ROI pixel comparison to rendered QA frames, excluding subtitle and anti-alias margins. Record warnings separately from blockers in `quality-report.json`.

- [ ] **Step 4: Integrate renderer lifecycle**

Compile and atomically snapshot `motion-program.json` before preview. Sample two frames per Beat, write recipe/Claim/timing labels into the contact sheet, and invalidate preview/QC/approval whenever a Director input Hash changes.

- [ ] **Step 5: Run Chunk 2 verification**

```bash
npm test -- --run src/ResearchVideo scripts/lib/research-video-quality.test.mjs scripts/lib/research-video-render.test.mjs
npm run typecheck
```

---

## Chunk 3: Server, Agent And Workbench

### Task 8: Persist V2 director artifacts and extend revision invalidation

**Files:**

- Modify: `server/services/project-store.ts`
- Modify: `server/services/project-store.test.ts`
- Modify: `server/services/review-draft-service.ts`
- Modify: `server/services/review-draft-service.test.ts`
- Modify: `server/services/revision-service.ts`
- Modify: `server/services/revision-service.test.ts`
- Modify: `shared/contracts.ts`

- [ ] **Step 1: Write failing service tests**

Cover atomic Director V2/recommendation/MotionProgram writes, V1 read-only loading, Hash conflicts, registry mismatch, director-only versus content changes, server-computed TTS/image reuse, stale preview deletion and immutable source revisions.

- [ ] **Step 2: Confirm failure**

```bash
npm test -- --run server/services/project-store.test.ts server/services/review-draft-service.test.ts server/services/revision-service.test.ts
```

- [ ] **Step 3: Implement persistence and invalidation**

ProjectStore loads both Director versions and only writes V2 after strict validation. ReviewDraftService stores complete draft PlanningBundle/DirectorSpec plus base Hashes and registry version. Applying pure director changes creates a new revision at `assets_ready`; content changes return to `awaiting_approval`.

- [ ] **Step 4: Protect historical artifacts**

Never overwrite the source project or copy preview approval. Reuse only assets whose content Hash, asset Hash and media probe remain valid. Preserve run snapshots and write the exact invalidation matrix into the applied draft audit.

- [ ] **Step 5: Run focused service tests**

Expected: V1 remains readable, V2 writes are atomic and stale approval cannot survive a director change.

### Task 9: Add API and constrained Pi tools

**Files:**

- Modify: `server/app.ts`
- Modify: `server/app.test.ts`
- Modify: `server/services/pi-agent.ts`
- Modify: `server/services/pi-agent.test.ts`
- Modify: `web/src/api.ts`
- Modify: `shared/contracts.ts`

- [ ] **Step 1: Write failing API and Agent tests**

Cover `GET /shot-recipes`, draft V2 save/validate/apply, Beat preview job, path/ID validation, three candidates, model failure fallback, tool whitelist, protected action denial, context truncation and secret redaction.

- [ ] **Step 2: Confirm failure**

```bash
npm test -- --run server/app.test.ts server/services/pi-agent.test.ts
```

- [ ] **Step 3: Add APIs**

Implement the endpoints from the Review Workspace spec. Responses expose registry metadata and local preview artifact IDs, never compiler functions, absolute paths or URLs supplied by project data. Reuse current job lock, RunStore, SSE and confirmation behavior.

- [ ] **Step 4: Add Pi tools**

Register `list_shot_recipes`, `recommend_shot_recipes`, `generate_director_spec`, `validate_director_spec`, `save_director_spec`, and `propose_review_changes`. Existing planning tools remain. The Agent may save a validated director or draft but may not approve preview, generate paid assets or render final.

- [ ] **Step 5: Run API/Agent tests and security regression**

```bash
npm test -- --run server/app.test.ts server/services/pi-agent.test.ts server/core/security.test.ts web/src/api.test.ts
```

### Task 10: Build the Review Desk recipe editor

**Files:**

- Create: `web/src/components/RecipeCandidateGallery.tsx`
- Create: `web/src/components/RecipeParameterInspector.tsx`
- Create: `web/src/components/RecipePhaseTimeline.tsx`
- Modify: `web/src/components/QualityWorkspace.tsx`
- Modify: `web/src/components/QualityWorkspace.test.tsx`
- Modify: `web/src/styles.css`
- Modify: `web/src/styles.test.ts`
- Modify: `web/src/App.tsx`

- [ ] **Step 1: Write failing UI tests**

Cover current plus three candidates, loop preview, compatibility explanations, bounded controls, phase dragging, previous/current/next continuity, draft persistence, Hash conflict, Diff, local preview, A/B mode, stale approval and disabled Stop when idle.

- [ ] **Step 2: Confirm failure**

```bash
npm test -- --run web/src/components/QualityWorkspace.test.tsx web/src/styles.test.ts web/src/App.test.tsx
```

- [ ] **Step 3: Implement focused components**

Keep `QualityWorkspace` as the orchestrator. Candidate gallery owns selection; parameter inspector renders controls from registry metadata; phase timeline owns four tracks and bounds. Do not add a free-form JSON editor.

- [ ] **Step 4: Implement responsive and accessible behavior**

At desktop show navigation/player/inspector; below 1200px use an inspector drawer; below 900px use tabs. Add keyboard Beat navigation, play/pause, visible focus, tooltips and stable fixed control dimensions.

- [ ] **Step 5: Run UI tests and build**

```bash
npm test -- --run web/src
npm run workbench:build
```

Expected: no overflow or test regressions, production Workbench builds successfully.

---

## Chunk 4: End-To-End Acceptance And `r9`

### Task 11: Add end-to-end recipe workflow coverage

**Files:**

- Create: `e2e/shot-recipe-review.spec.ts`
- Create: `fixtures/research-video/shot-recipe-director-v2.json`
- Modify: `package.json` only if the existing E2E command needs to include the new spec

- [ ] **Step 1: Add a no-cost E2E fixture**

Use synthetic narration and local media. Cover upload/planning fixture load, V2 director generation, candidate replacement, parameter edit, validation, director-only revision, Beat preview, full preview, quality review and stop at `awaiting_preview_approval`.

- [ ] **Step 2: Verify failure before final wiring**

Run the repository's existing Playwright command or:

```bash
npx playwright test e2e/shot-recipe-review.spec.ts
```

- [ ] **Step 3: Complete missing wiring without paid calls**

Fix only failures in the documented flow. The E2E test must not call AICodeMirror, OpenRouter TTS or image providers.

- [ ] **Step 4: Verify desktop and responsive screenshots**

Run at desktop, 1200px and 900px. Assert no overlap, clipped labels, inaccessible controls or invalid media links.

### Task 12: Create and evaluate `agent-report-01-r9`

**Files/Artifacts:**

- Create through revision service: `video-projects/agent-report-01-r9/`
- Preserve: `video-projects/agent-report-01-r8/`

- [ ] **Step 1: Verify the baseline before revision**

Record `r8` state, PlanningBundle Hash, TTS/image asset Hashes, 14 Beat IDs, duration, preview Hash and quality report. Do not modify `r8`.

- [ ] **Step 2: Create the V2 director revision**

Generate top-three recommendations and DirectorSpec V2 for all Beats. Select at least 8 distinct Beat recipes, no adjacent repeated family, and valid transitions. Apply as a director-only revision so TTS/images are reused.

- [ ] **Step 3: Prove asset reuse**

Compare `r8` and `r9` narration/image input and output Hashes. Any unexpected TTS/image generation request is a failure; stop and repair invalidation logic.

- [ ] **Step 4: Build only through preview and technical QC**

Run the normal build/resume path. Confirm `r9` reaches `awaiting_preview_approval`, not `qc_passed` or `final_ready`.

- [ ] **Step 5: Perform A/B review**

Use synchronized `r8/r9` playback and the eight-dimension scorecard. Require average at least 4/5, no dimension below 3/5, and material improvement in visual complementarity, rhythm, continuity and overall finish. Record unresolved warnings rather than auto-approving.

### Task 13: Full regression and formal handoff

- [ ] **Step 1: Run all automated checks**

```bash
npm run lint
npm run typecheck
npm test -- --run
npm run workbench:build
```

Expected: all commands exit 0.

- [ ] **Step 2: Run formal project validation**

```bash
npm run video:check -- --project agent-report-01-r9 --formal
```

Expected: Director/recipe/MotionProgram and existing asset/media checks pass; project remains pending human preview approval.

- [ ] **Step 3: Audit secrets and project immutability**

Search Workbench responses, SSE, run snapshots, `r9` artifacts and logs for `.env` values, Authorization headers and complete upstream responses. Verify `r8` file Hashes are unchanged.

- [ ] **Step 4: Produce the handoff summary**

Report implemented contracts, test totals, `r9` state, preview/contact-sheet/quality paths, asset reuse proof, A/B scores, remaining warnings and the exact next action. Do not call `approve-preview` or render final MP4.

