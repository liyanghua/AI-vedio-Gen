import {useMemo, useState, type ReactNode} from 'react';
import {Check, CircleAlert, Play} from 'lucide-react';
import type {ShotRecipeResponse} from '../api';

type Candidate = ShotRecipeResponse['candidates'][number];

interface RecipeCandidateGalleryProps {
  currentRecipeId: Candidate['recipeId'];
  candidates: Candidate[];
  recipes: ShotRecipeResponse['recipes'];
  onSelect: (candidate: Candidate) => void;
  children?: ReactNode;
}

const FixtureLoop = ({family, recipeId}: {family: string; recipeId: string}) => (
  <div className={`recipe-fixture family-${family}`} aria-label={`${recipeId} 本地循环预览`}>
    <Play size={13}/>
    <span/><span/><span/>
  </div>
);

export const RecipeCandidateGallery = ({currentRecipeId, candidates, recipes, onSelect, children}: RecipeCandidateGalleryProps) => {
  const tabs = useMemo(() => {
    const byId = new Map(candidates.map((candidate) => [candidate.recipeId, candidate]));
    const current = byId.get(currentRecipeId);
    return [...(current ? [current] : []), ...candidates.filter((candidate) => candidate.recipeId !== currentRecipeId)];
  }, [candidates, currentRecipeId]);
  const [activeId, setActiveId] = useState(currentRecipeId);
  const active = tabs.find((candidate) => candidate.recipeId === activeId) ?? tabs[0];
  const metadata = recipes.find((recipe) => recipe.id === active?.recipeId);
  if (!active || !metadata) return null;
  const selected = active.recipeId === currentRecipeId;
  const moveTab = (offset: number) => {
    const index = Math.max(0, tabs.findIndex((candidate) => candidate.recipeId === active.recipeId));
    setActiveId(tabs[(index + offset + tabs.length) % tabs.length]!.recipeId);
  };
  return <section className="recipe-gallery" aria-label="镜头配方候选">
    <header><div><h3>镜头配方</h3><p>当前：{recipes.find((recipe) => recipe.id === currentRecipeId)?.displayName ?? currentRecipeId}</p></div><span>{candidates.length} 个合法候选</span></header>
    <div className="recipe-tabs" role="tablist" aria-label="配方候选" onKeyDown={(event) => {if (event.key === 'ArrowRight') moveTab(1); if (event.key === 'ArrowLeft') moveTab(-1);}}>
      {tabs.map((candidate) => {
        const recipe = recipes.find((item) => item.id === candidate.recipeId);
        return <button key={candidate.recipeId} role="tab" aria-selected={candidate.recipeId === active.recipeId} onClick={() => setActiveId(candidate.recipeId)}><strong>{recipe?.displayName ?? candidate.recipeId}</strong><small>{candidate.recipeId}</small></button>;
      })}
    </div>
    <div className="recipe-tab-panel" role="tabpanel">
      <FixtureLoop family={active.family} recipeId={active.recipeId}/>
      <div className="recipe-candidate-head"><div><strong>{metadata.displayName}</strong><small>{active.recipeId} · {active.family}</small></div><span>{active.score.toFixed(0)} 分</span></div>
      <p>{metadata.purpose}</p>
      <div className="recipe-fit-details"><section><h4>推荐依据</h4><ul>{active.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul></section><section><h4>Anchor</h4><code>{Object.entries(active.proposedBinding.anchorBindings).map(([slot, anchor]) => `${slot} → ${anchor}`).join(' · ')}</code></section></div>
      {active.warnings.map((warning) => <p className="recipe-warning" key={warning}><CircleAlert size={12}/>{warning}</p>)}
      <button className="secondary-button" disabled={selected} aria-label={`使用配方 ${active.recipeId}`} onClick={() => onSelect(active)}>{selected ? <Check size={14}/> : <Play size={14}/>} {selected ? '当前配方' : '使用此配方'}</button>
      {selected && children}
    </div>
  </section>;
};
