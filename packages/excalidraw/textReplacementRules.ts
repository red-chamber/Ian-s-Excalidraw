export type TextReplacementRule = Readonly<{ id: string; name: string }> &
  (
    | Readonly<{ kind: "find"; pattern: string; flags: string }>
    | Readonly<{ kind: "replace"; replacement: string }>
  );

export const getFindRuleError = (pattern: string, flags: string) => {
  try {
    new RegExp(pattern, flags.trim());
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
};

export const restoreTextReplacementRules = (
  input: unknown,
): readonly TextReplacementRule[] => {
  if (!Array.isArray(input)) {
    return [];
  }

  const rules = new Map<string, TextReplacementRule>();
  for (const entry of input) {
    if (!entry || typeof entry !== "object") {
      continue;
    }

    const { id, name, kind } = entry as Partial<TextReplacementRule>;
    if (
      typeof id !== "string" ||
      !id ||
      typeof name !== "string" ||
      !name.trim()
    ) {
      continue;
    }

    if (kind === "find") {
      const { pattern, flags } = entry;
      if (
        typeof pattern === "string" &&
        pattern &&
        typeof flags === "string" &&
        !getFindRuleError(pattern, flags)
      ) {
        rules.set(id, {
          id,
          name: name.trim(),
          kind,
          pattern,
          flags: flags.trim(),
        });
      }
    } else if (kind === "replace" && typeof entry.replacement === "string") {
      rules.set(id, {
        id,
        name: name.trim(),
        kind,
        replacement: entry.replacement,
      });
    }
  }
  return [...rules.values()];
};
