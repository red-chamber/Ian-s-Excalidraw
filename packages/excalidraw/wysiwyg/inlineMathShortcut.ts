export const getInlineMathShortcut = (
  before: string,
  input: string | null,
  from: number,
  to: number,
) =>
  before === "m" && input === "k" && from === to
    ? { from: from - 1, to, insert: " $$ ", caret: from + 1 }
    : null;
