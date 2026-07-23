import {useEffect, useState} from 'react';
import {cancelRender, continueRender, delayRender, staticFile} from 'remotion';

export const researchFontConfig = {
  family: 'ResearchVideoCJK',
  fileName: 'NotoSansSC-VariableFont_wght.ttf',
  format: 'truetype',
  fallbackFamily: '"Noto Sans CJK SC", "Microsoft YaHei", Arial, sans-serif',
} as const;

export const createResearchFontFaceCss = (source: string) =>
  `@font-face { font-family: '${researchFontConfig.family}'; src: url('${source}') format('${researchFontConfig.format}'); font-style: normal; font-weight: 100 900; font-display: block; }`;

export const getResearchFontFamily = () =>
  `'${researchFontConfig.family}', ${researchFontConfig.fallbackFamily}`;

type FontSetLike = {
  load: (descriptor: string) => PromiseLike<unknown>;
};

export const loadResearchFont = async (fontSet: FontSetLike) => {
  await fontSet.load(`700 1em '${researchFontConfig.family}'`);
};

export const ResearchFontLoader = () => {
  const [handle] = useState(() =>
    delayRender('Loading ResearchVideo bundled font'),
  );

  useEffect(() => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      continueRender(handle);
    };

    loadResearchFont(document.fonts).then(finish).catch((error: unknown) => {
      settled = true;
      cancelRender(
        error instanceof Error
          ? error
          : new Error('Could not load ResearchVideo bundled font.'),
      );
    });

    return finish;
  }, [handle]);

  return (
    <style>
      {createResearchFontFaceCss(
        staticFile(`fonts/${researchFontConfig.fileName}`),
      )}
    </style>
  );
};
