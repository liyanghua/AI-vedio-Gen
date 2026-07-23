import {z} from 'zod';

const safeId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/u);
const sha256 = z.string().regex(/^[a-f0-9]{64}$/u);

export const anchorVisualStyleSchema = z.object({
  textTone: z.enum(['auto', 'ink', 'white', 'muted']).optional(),
  backdrop: z.enum(['none', 'scrim-light', 'scrim-dark']).optional(),
  scrimOpacity: z.number().min(0.2).max(0.75).optional(),
  emphasis: z.enum(['normal', 'strong']).optional(),
  textScale: z.number().min(0.9).max(1.15).optional(),
  maxWidth: z.enum(['narrow', 'standard', 'wide']).optional(),
  position: z.enum(['default', 'safe-left', 'safe-center', 'safe-right']).optional(),
  align: z.enum(['left', 'center', 'right']).optional(),
}).strict().refine((value) => value.backdrop !== undefined || value.scrimOpacity === undefined, {
  message: 'scrimOpacity requires a backdrop.',
  path: ['scrimOpacity'],
});

export const visualStyleOverridesSchema = z.object({
  schemaVersion: z.literal(1),
  projectId: z.string().regex(/^[a-z0-9][a-z0-9-]{1,62}$/u),
  planningHash: sha256,
  directorHash: sha256,
  beats: z.array(z.object({
    beatId: safeId,
    anchors: z.record(safeId, anchorVisualStyleSchema).refine((anchors) => Object.keys(anchors).length > 0 && Object.keys(anchors).length <= 16),
  }).strict()).max(18),
}).strict().superRefine((value, context) => {
  const ids = new Set<string>();
  value.beats.forEach((beat, index) => {
    if (ids.has(beat.beatId)) context.addIssue({code: 'custom', message: `Duplicate Beat override: ${beat.beatId}.`, path: ['beats', index, 'beatId']});
    ids.add(beat.beatId);
  });
});

export type AnchorVisualStyle = z.infer<typeof anchorVisualStyleSchema>;
export type VisualStyleOverrides = z.infer<typeof visualStyleOverridesSchema>;

export const visualAuditSchema = z.object({
  schemaVersion: z.literal(1),
  renderHash: sha256,
  beats: z.array(z.object({
    beatId: safeId,
    labelStatus: z.enum(['passed', 'blocked']),
    surfaceMode: z.enum(['light-surface', 'dark-surface', 'image']),
    anchors: z.array(z.object({
      anchorId: safeId,
      ratio: z.number().finite().nullable(),
      minimum: z.number().positive(),
      status: z.enum(['passed', 'blocked']),
      qaFrame: z.number().int().nonnegative(),
    }).strict()),
  }).strict()),
}).strict();

export type VisualAudit = z.infer<typeof visualAuditSchema>;
export type VisualSurfaceMode = VisualAudit['beats'][number]['surfaceMode'];

const colors = {
  ink: '#102A43',
  white: '#FFFFFF',
  muted: '#627D98',
  surface: '#F7FAFC',
  darkScrim: '#0A1822',
} as const;

const channel = (value: number) => {
  const normalized = value / 255;
  return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
};

const luminance = (hex: string) => {
  const values = [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16));
  return 0.2126 * channel(values[0]!) + 0.7152 * channel(values[1]!) + 0.0722 * channel(values[2]!);
};

const contrastRatio = (foreground: string, background: string) => {
  const [light, dark] = [luminance(foreground), luminance(background)].sort((left, right) => right - left);
  return (light! + 0.05) / (dark! + 0.05);
};

type VisualContext = {immersive?: boolean; surfaceMode?: VisualSurfaceMode; role: 'title' | 'body'};

const surfaceModeFor = (context: VisualContext): VisualSurfaceMode =>
  context.surfaceMode ?? (context.immersive ? 'image' : 'light-surface');

const resolveTokens = (style: AnchorVisualStyle, context: VisualContext) => {
  const surfaceMode = surfaceModeFor(context);
  const backdrop = style.backdrop ?? (surfaceMode === 'image' || surfaceMode === 'dark-surface' ? 'scrim-dark' : 'none');
  const tone = style.textTone === undefined || style.textTone === 'auto'
    ? backdrop === 'scrim-dark' ? 'white' : 'ink'
    : style.textTone;
  const opacity = backdrop === 'none' ? 0 : Math.max(style.scrimOpacity ?? (context.role === 'title' ? 0.55 : 0.72), context.role === 'title' ? 0.55 : 0.62);
  return {backdrop, tone, opacity};
};

export const resolveAnchorVisualStyle = (style: AnchorVisualStyle = {}, context: VisualContext) => {
  const {backdrop, tone, opacity} = resolveTokens(style, context);
  const maxWidths = {narrow: 920, standard: 1240, wide: 1500};
  const positions = {
    default: {},
    'safe-left': {marginLeft: 0, marginRight: 'auto'},
    'safe-center': {marginLeft: 'auto', marginRight: 'auto'},
    'safe-right': {marginLeft: 'auto', marginRight: 0},
  } as const;
  return {
    color: colors[tone],
    ...(backdrop === 'scrim-dark' ? {backgroundColor: `rgba(10,24,34,${opacity.toFixed(2)})`} : {}),
    ...(backdrop === 'scrim-light' ? {backgroundColor: `rgba(255,255,255,${opacity.toFixed(2)})`} : {}),
    ...(backdrop !== 'none' ? {padding: '12px 16px', borderRadius: 4} : {}),
    fontWeight: style.emphasis === 'strong' ? 820 : undefined,
    maxWidth: maxWidths[style.maxWidth ?? 'wide'],
    textAlign: style.align,
    ...positions[style.position ?? 'default'],
  };
};

export const evaluateAnchorContrast = (style: AnchorVisualStyle = {}, context: VisualContext) => {
  const minimum = context.role === 'title' ? 3 : 4.5;
  const {backdrop, tone} = resolveTokens(style, context);
  const surfaceMode = surfaceModeFor(context);
  if (surfaceMode === 'image' && backdrop === 'none') return {status: 'blocked' as const, ratio: null, minimum};
  const background = backdrop === 'scrim-dark' || surfaceMode === 'dark-surface' ? colors.darkScrim : colors.surface;
  const ratio = Number(contrastRatio(colors[tone], background).toFixed(2));
  return {status: ratio >= minimum ? 'passed' as const : 'blocked' as const, ratio, minimum};
};

export const resolveSceneSurfaceMode = ({
  visualStrategy,
  imageAsset,
  imageFailed = false,
  darkSurface = false,
}: {
  visualStrategy?: string;
  imageAsset?: string;
  imageFailed?: boolean;
  darkSurface?: boolean;
}): VisualSurfaceMode => {
  if (darkSurface) return 'dark-surface';
  return !imageFailed && Boolean(imageAsset) && (visualStrategy === 'generated-image' || visualStrategy === 'source-image')
    ? 'image'
    : 'light-surface';
};

const cssNumber = (value: string | number | undefined) => value === undefined ? undefined : String(value);

export const compileAnchorVisualStyleCss = (
  styles: Record<string, AnchorVisualStyle> | undefined,
  context: {surfaceMode: VisualSurfaceMode},
) => Object.entries(styles ?? {}).flatMap(([anchorId, style]) => {
  const resolved = resolveAnchorVisualStyle(style, {surfaceMode: context.surfaceMode, role: anchorId === 'title' || anchorId === 'primary-value' ? 'title' : 'body'});
  const declarations = [
    `color:${resolved.color}!important`,
    resolved.backgroundColor ? `background-color:${resolved.backgroundColor}!important` : null,
    resolved.fontWeight ? `font-weight:${cssNumber(resolved.fontWeight)}!important` : null,
    resolved.maxWidth ? `max-width:${cssNumber(resolved.maxWidth)}px!important` : null,
    resolved.textAlign ? `text-align:${resolved.textAlign}!important` : null,
  ].filter(Boolean).join(';');
  const selector = `[data-director-anchor="${anchorId}"]`;
  return [
    `${selector}{${declarations}}`,
    `${selector} text{fill:${resolved.color}!important}`,
  ];
}).join('\n');

export const buildVisualAudit = ({
  renderHash,
  beats,
  scenes,
  overrides,
}: {
  renderHash: string;
  beats: Array<{id: string; visualStrategy: string; anchors: string[]; qaFrames?: number[]}>;
  scenes: Array<{id: string; imageAsset?: string}>;
  overrides: VisualStyleOverrides | null;
}): VisualAudit => {
  const sceneById = new Map(scenes.map((scene) => [scene.id, scene]));
  const overrideById = new Map((overrides?.beats ?? []).map((beat) => [beat.beatId, beat.anchors]));
  return visualAuditSchema.parse({
    schemaVersion: 1,
    renderHash,
    beats: beats.map((beat) => {
      const scene = sceneById.get(beat.id);
      const surfaceMode = resolveSceneSurfaceMode({visualStrategy: beat.visualStrategy, imageAsset: scene?.imageAsset});
      const qaFrame = beat.qaFrames?.[0] ?? 0;
      const anchors = beat.anchors.map((anchorId) => {
        const result = evaluateAnchorContrast(overrideById.get(beat.id)?.[anchorId] ?? {textTone: 'auto'}, {
          surfaceMode,
          role: anchorId === 'title' || anchorId === 'primary-value' ? 'title' : 'body',
        });
        return {anchorId, ...result, qaFrame};
      });
      return {beatId: beat.id, surfaceMode, labelStatus: anchors.some((anchor) => anchor.status === 'blocked') ? 'blocked' : 'passed', anchors};
    }),
  });
};
