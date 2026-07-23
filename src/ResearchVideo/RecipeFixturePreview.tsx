import {AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {z} from 'zod';
import {recipeIdSchema} from './recipes/contracts';
import {getRecipeFixture} from './recipes/fixtures';
import {getRecipe} from './recipes/registry';
import {researchTheme} from './theme';

export const recipeFixturePreviewSchema = z.object({recipeId: recipeIdSchema}).strict();
export type RecipeFixturePreviewProps = z.infer<typeof recipeFixturePreviewSchema>;
export const recipeFixturePreviewDefaults: RecipeFixturePreviewProps = {recipeId: 'statement-spotlight'};

export const RecipeFixturePreview = ({recipeId}: RecipeFixturePreviewProps) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const fixture = getRecipeFixture(recipeId);
  const recipe = getRecipe(recipeId);
  if (!fixture || !recipe) return null;
  const enter = spring({frame, fps, config: {damping: 18, stiffness: 120}, durationInFrames: 50});
  const action = interpolate(frame, [35, 120], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const settle = spring({frame: frame - 110, fps, config: {damping: 20, stiffness: 150}, durationInFrames: 35});
  const flow = recipe.family === 'flow' || recipe.family === 'transition';
  const quantitative = recipe.family === 'quantitative';
  const spatial = recipe.family === 'spatial';
  return <AbsoluteFill style={{backgroundColor: researchTheme.colors.surface, color: researchTheme.colors.ink, fontFamily: researchTheme.fontFamily, padding: 80, boxSizing: 'border-box'}}>
    <div style={{fontSize: 22, color: researchTheme.colors.blue, fontWeight: 750}}>{recipe.family.toUpperCase()} · {recipeId}</div>
    <h1 style={{fontSize: 58, margin: '18px 0 12px', letterSpacing: 0}}>{fixture.title}</h1>
    <p style={{fontSize: 28, color: researchTheme.colors.muted, margin: 0}}>{fixture.message}</p>
    <div style={{position: 'absolute', left: 120, right: 120, top: 330, bottom: 120, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 28, transform: `scale(${spatial ? 0.96 + action * 0.08 : 1})`}}>
      {[0, 1, 2].map((index) => {
        const progress = Math.max(0, Math.min(1, enter - index * 0.14));
        const x = flow ? index * 210 - 210 : (index - 1) * (1 - action) * 160;
        const y = quantitative ? (2 - index) * 90 * (1 - action) : (1 - progress) * 90;
        return <div key={index} style={{width: 260, height: 180, border: `3px solid ${index === 1 ? researchTheme.colors.brightBlue : researchTheme.colors.line}`, backgroundColor: researchTheme.colors.white, padding: 26, boxSizing: 'border-box', opacity: progress, transform: `translate(${x}px, ${y}px) scale(${0.92 + progress * 0.08 + settle * 0.02})`, boxShadow: `0 ${12 - action * 8}px ${28 - action * 12}px rgba(16,42,67,0.12)`}}><strong style={{fontSize: 28}}>节点 {index + 1}</strong><p style={{fontSize: 21, color: researchTheme.colors.muted}}>结构化信息</p></div>;
      })}
      {flow ? <div style={{position: 'absolute', left: '18%', right: '18%', height: 6, backgroundColor: researchTheme.colors.brightBlue, transformOrigin: 'left', transform: `scaleX(${action})`, zIndex: -1}}/> : null}
    </div>
  </AbsoluteFill>;
};
