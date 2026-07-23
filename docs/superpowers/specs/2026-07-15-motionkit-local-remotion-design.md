# MotionKit Local Remotion Design

## Goal

Create a local Remotion workspace for editing, previewing, and rendering programmable videos. No website, cloud deployment, or account credentials are involved.

## Architecture

- Remotion Studio provides the browser-based local editor and preview.
- React and TypeScript define compositions.
- A `MotionKitIntro` composition demonstrates parameterized text, colors, and animation.
- Zod-backed input props appear as editable controls in Remotion Studio.
- Remotion CLI renders the composition locally to `out/motionkit-intro.mp4`.

## Composition

`MotionKitIntro` is 1920x1080, 30 fps, and 180 frames (6 seconds). It contains an original title sequence, animated accent geometry, a progress rail, and an ending callout. Animation is derived only from `useCurrentFrame()` and `interpolate()`/`spring()` so every frame is deterministic.

Editable props:

- `title`
- `subtitle`
- `accentColor`
- `backgroundColor`

## Commands

- `npm run dev`: open Remotion Studio locally.
- `npm run lint`: run ESLint.
- `npm run typecheck`: run TypeScript without emitting files.
- `npm test -- --run`: run unit tests.
- `npm run render`: render the default MP4 locally.

## Verification

- Tests cover input schema defaults and timeline phase calculations.
- Lint, typecheck, and tests pass.
- Remotion can enumerate the registered composition.
- A real MP4 render completes and has nonzero size.
- Remotion Studio loads locally without browser console errors.

## Out of Scope

- Next.js or any product website.
- Vercel, GitHub Actions, or cloud rendering.
- Remotion Lambda.
- Authentication, storage, or analytics.
