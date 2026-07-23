export const HOOK_TITLE_MAX_LINES = 2;

export type HookTitleLayout = {
  fontSize: 48 | 42 | 36;
  lineClamp: typeof HOOK_TITLE_MAX_LINES;
  maxWidth: number;
};

export const getHookTitleLayout = (title: string): HookTitleLayout => {
  const length = [...title].length;

  return {
    fontSize: length <= 18 ? 48 : length <= 28 ? 42 : 36,
    lineClamp: HOOK_TITLE_MAX_LINES,
    maxWidth: 1400,
  };
};
