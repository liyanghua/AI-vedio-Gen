import {readFileSync} from "node:fs";
import {describe, expect, it} from "vitest";

const styles = readFileSync(new URL("./styles.css", import.meta.url), "utf8");

describe("workbench responsive breakpoints", () => {
  it("moves the Agent panel into a drawer at the 1200px acceptance width", () => {
    expect(styles).toMatch(
      /@media \(max-width: 1200px\) \{\s*\.workspace/,
    );
  });

  it("switches to panel tabs at the 900px acceptance width", () => {
    expect(styles).toMatch(/@media \(max-width: 900px\) \{\s*body/);
  });

  it("keeps recipe previews and bounded controls stable across review breakpoints", () => {
    expect(styles).toMatch(/\.recipe-fixture\s*\{[^}]*aspect-ratio:\s*16\s*\/\s*9/su);
    expect(styles).toMatch(/\.recipe-parameter-inspector[^}]*input\[type="range"\][^{]*\{[^}]*width:/su);
    expect(styles).toMatch(/\.recipe-tabs\s*\{[^}]*display:\s*flex[^}]*flex-wrap:\s*wrap/su);
    expect(styles).toMatch(/@media \(max-width: 900px\)[\s\S]*\.recipe-tabs\s*\{[^}]*flex-wrap:\s*nowrap[^}]*overflow-x:\s*auto/su);
  });

  it("fits the review desk inside the real middle-column width", () => {
    expect(styles).toMatch(/\.review-desk\s*\{[^}]*grid-template-columns:\s*180px\s+minmax\(0,\s*1fr\)/su);
    expect(styles).toMatch(/\.review-inspector\s*\{[^}]*grid-column:\s*1\s*\/\s*-1[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/su);
    expect(styles).toMatch(/@media \(min-width:\s*1800px\)[\s\S]*\.review-desk\s*\{[^}]*grid-template-columns:\s*210px\s+minmax\(460px,\s*1fr\)\s+320px/su);
  });

  it("keeps the recipe workspace in the same center flow as the four-track timeline", () => {
    expect(styles).toMatch(/\.review-center\s*\{[^}]*grid-column:\s*2[^}]*display:\s*grid[^}]*gap:\s*16px/su);
    expect(styles).toMatch(/\.review-stage\s*\{[^}]*padding:\s*16px\s+16px\s+0/su);
    expect(styles).toMatch(/\.recipe-workspace\s*\{[^}]*padding:\s*0\s+16px\s+16px/su);
    expect(styles).not.toMatch(/\.recipe-workspace\s*\{[^}]*grid-row:\s*2/su);
    expect(styles).toMatch(/@media \(max-width: 900px\)[\s\S]*\.review-stage\s*\{[^}]*padding:\s*10px\s+10px\s+0/su);
    expect(styles).toMatch(/@media \(max-width: 900px\)[\s\S]*\.recipe-workspace\s*\{[^}]*padding:\s*0\s+10px\s+10px/su);
  });

  it("lets quality review use full height and removes the narrow stage minimum", () => {
    expect(styles).toMatch(/\.artifact-viewer\.quality-viewer\s*\{[^}]*max-height:\s*none[^}]*overflow:\s*visible/su);
    expect(styles).toMatch(/\.stage-rail\s*\{[^}]*grid-template-columns:\s*repeat\(11,\s*minmax\(58px,\s*1fr\)\)[^}]*min-width:\s*0/su);
    expect(styles).toMatch(/@media \(max-width:\s*1200px\)[\s\S]*\.stage-rail\s*\{[^}]*min-width:\s*0/su);
  });
});
