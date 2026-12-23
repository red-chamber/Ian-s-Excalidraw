import { memo, useState } from "react";

import { randomId } from "@excalidraw/common";

import { useI18n } from "../i18n";
import { getFindRuleError } from "../textReplacementRules";

import { useExcalidrawSetAppState } from "./App.context";

import type { TextReplacementRule } from "../textReplacementRules";

import "./TextReplacementLibrary.scss";

const blankRule = {
  id: "",
  name: "",
  kind: "find" as TextReplacementRule["kind"],
  pattern: "",
  flags: "",
  replacement: "",
};

export const TextReplacementLibraryPanel = memo(
  ({ rules }: { rules: readonly TextReplacementRule[] }) => {
    const { t } = useI18n();
    const setAppState = useExcalidrawSetAppState();
    const [draft, setDraft] = useState(blankRule);
    const [error, setError] = useState("");
    const updateDraft = (patch: Partial<typeof blankRule>) => {
      setDraft((current) => ({ ...current, ...patch }));
      setError("");
    };
    const reset = () => {
      setDraft(blankRule);
      setError("");
    };

    return (
      <details className="text-replacement-library">
        <summary>{t("replacementRules.title")}</summary>
        {rules.length > 0 && (
          <label>
            {t("replacementRules.saved")}
            <select
              value={draft.id}
              onChange={(event) => {
                const rule = rules.find(
                  ({ id }) => id === event.currentTarget.value,
                );
                setDraft(rule ? { ...blankRule, ...rule } : blankRule);
                setError("");
              }}
            >
              <option value="">{t("replacementRules.new")}</option>
              <optgroup label={t("replacementRules.findRule")}>
                {rules
                  .filter((rule) => rule.kind === "find")
                  .map((rule) => (
                    <option key={rule.id} value={rule.id}>
                      {rule.name}
                    </option>
                  ))}
              </optgroup>
              <optgroup label={t("replacementRules.replaceRule")}>
                {rules
                  .filter((rule) => rule.kind === "replace")
                  .map((rule) => (
                    <option key={rule.id} value={rule.id}>
                      {rule.name}
                    </option>
                  ))}
              </optgroup>
            </select>
          </label>
        )}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const name = draft.name.trim();
            if (!name || (draft.kind === "find" && !draft.pattern)) {
              return;
            }
            const id = draft.id || randomId();
            let rule: TextReplacementRule;
            if (draft.kind === "find") {
              const flags = draft.flags.trim();
              const message = getFindRuleError(draft.pattern, flags);
              if (message) {
                setError(t("textSearch.invalid", { message }));
                return;
              }
              rule = { id, name, kind: "find", pattern: draft.pattern, flags };
            } else {
              rule = {
                id,
                name,
                kind: "replace",
                replacement: draft.replacement,
              };
            }
            setAppState(({ textReplacementRules: current }) => ({
              textReplacementRules: draft.id
                ? current.map((item) => (item.id === draft.id ? rule : item))
                : [...current, rule],
            }));
            setDraft({ ...blankRule, ...rule });
            setError("");
          }}
        >
          <label>
            {t("replacementRules.kind")}
            <select
              value={draft.kind}
              onChange={(event) =>
                updateDraft({
                  kind:
                    event.currentTarget.value === "find" ? "find" : "replace",
                })
              }
            >
              <option value="find">{t("replacementRules.findRule")}</option>
              <option value="replace">
                {t("replacementRules.replaceRule")}
              </option>
            </select>
          </label>
          <label>
            {t("replacementRules.name")}
            <input
              value={draft.name}
              required
              onChange={(event) =>
                updateDraft({ name: event.currentTarget.value })
              }
            />
          </label>
          {draft.kind === "find" ? (
            <>
              <label>
                {t("textSearch.regex")}
                <input
                  value={draft.pattern}
                  required
                  spellCheck={false}
                  autoComplete="off"
                  onChange={(event) =>
                    updateDraft({ pattern: event.currentTarget.value })
                  }
                />
              </label>
              <label>
                {t("textSearch.flags")}
                <input
                  value={draft.flags}
                  placeholder="i"
                  spellCheck={false}
                  autoComplete="off"
                  onChange={(event) =>
                    updateDraft({ flags: event.currentTarget.value })
                  }
                />
              </label>
            </>
          ) : (
            <label>
              {t("replacementRules.template")}
              <textarea
                value={draft.replacement}
                placeholder={"$1, $&, $$"}
                rows={2}
                spellCheck={false}
                onChange={(event) =>
                  updateDraft({ replacement: event.currentTarget.value })
                }
              />
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="text-replacement-library__actions">
            <button type="submit">{t("replacementRules.save")}</button>
            {draft.id && (
              <button
                type="button"
                onClick={() => {
                  setAppState(({ textReplacementRules: current }) => ({
                    textReplacementRules: current.filter(
                      ({ id }) => id !== draft.id,
                    ),
                  }));
                  reset();
                }}
              >
                {t("replacementRules.delete")}
              </button>
            )}
          </div>
        </form>
      </details>
    );
  },
);
