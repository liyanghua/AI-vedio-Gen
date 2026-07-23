import type {RecipeParameterControl} from '../../../src/ResearchVideo/recipes/registry';

interface RecipeParameterInspectorProps {
  recipeId: string;
  parameters: Record<string, string | number | boolean>;
  controls: Record<string, RecipeParameterControl>;
  onChange: (name: string, value: string | number | boolean) => void;
}

const label = (name: string) => name.replace(/([A-Z])/gu, ' $1').replace(/^./u, (value) => value.toUpperCase());

export const RecipeParameterInspector = ({recipeId, parameters, controls, onChange}: RecipeParameterInspectorProps) => (
  <section className="recipe-parameter-inspector">
    <h3>配方参数</h3>
    <small>{recipeId} · 参数范围由注册表锁定</small>
    {Object.entries(controls).map(([name, control]) => {
      const value = parameters[name];
      if (control.type === 'select') return <label key={name}>{label(name)}<select aria-label={name} value={String(value)} onChange={(event) => onChange(name, event.target.value)}>{control.options.map((option) => <option key={String(option)} value={String(option)}>{String(option)}</option>)}</select></label>;
      if (control.type === 'toggle') return <label className="toggle-control" key={name}>{label(name)}<input aria-label={name} type="checkbox" checked={Boolean(value)} onChange={(event) => onChange(name, event.target.checked)}/></label>;
      return <label key={name}>{label(name)}<div><input aria-label={name} type="range" min={control.min} max={control.max} step={control.step} value={Number(value)} onChange={(event) => onChange(name, Number(event.target.value))}/><output>{Number(value).toFixed(control.step < 0.1 ? 2 : 1)}</output></div></label>;
    })}
  </section>
);
