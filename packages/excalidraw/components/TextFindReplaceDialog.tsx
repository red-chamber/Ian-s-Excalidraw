import { useEffect, useRef, useState } from "react";

import {
  getSearchableText,
  replaceTextMatches,
} from "../actions/actionFindReplaceText";
import { t } from "../i18n";

import { useApp } from "./App.context";
import { Button } from "./Button";
import { Dialog } from "./Dialog";
import { FilledButton } from "./FilledButton";

import type { TextSearchSource } from "../actions/actionFindReplaceText";
import type {
  TextSearchMatch,
  TextSearchRequest,
  TextSearchResult,
} from "../data/textSearch";
import type { AppClassProperties } from "../types";

import "./TextFindReplaceDialog.scss";

const requestTextMatches = async (
  view: AppClassProperties["ownerWindow"],
  request: TextSearchRequest,
  signal: AbortSignal,
): Promise<TextSearchResult | null> => {
  const { findTextMatches, WorkerUrl } = await import(
    "../data/textSearch-worker.chunk"
  );
  if (signal.aborted) {
    return null;
  }
  if (!request.query.regex || !view.Worker) {
    return findTextMatches(request);
  }
  if (!WorkerUrl) {
    throw new Error("The search worker is unavailable");
  }

  return new Promise((resolve, reject) => {
    const worker = new view.Worker(WorkerUrl, { type: "module" });
    const dispose = () => {
      signal.removeEventListener("abort", abort);
      view.clearTimeout(deadline);
      worker.terminate();
    };
    const abort = () => {
      dispose();
      resolve(null);
    };
    const deadline = view.setTimeout(() => {
      dispose();
      reject(new Error("The search took too long"));
    }, 3000);
    signal.addEventListener("abort", abort, { once: true });
    worker.onmessage = (event: MessageEvent<TextSearchResult>) => {
      dispose();
      resolve(event.data);
    };
    worker.onerror = () => {
      dispose();
      reject(new Error("Unable to search the selected text"));
    };
    worker.postMessage(request);
  });
};

type SearchResults = {
  sources: TextSearchSource[];
  matches: TextSearchMatch[];
  index: number;
};

export const TextFindReplaceDialog = ({
  elementIds,
}: {
  elementIds: readonly string[];
}) => {
  const app = useApp();
  const [pattern, setPattern] = useState("");
  const [regex, setRegex] = useState(false);
  const [flags, setFlags] = useState("");
  const [replacement, setReplacement] = useState("");
  const [results, setResults] = useState<SearchResults | null>(null);
  const [searching, setSearching] = useState(false);
  const [replaced, setReplaced] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  const invalidateSearch = () => {
    controller.current?.abort();
    setResults(null);
    setSearching(false);
    setReplaced(null);
    setError(null);
  };

  const find = async (after?: { id: string; offset: number }) => {
    controller.current?.abort();
    const current = new app.ownerWindow.AbortController();
    controller.current = current;
    const sources = elementIds.flatMap((id) => {
      const element = getSearchableText(app, id);
      return element ? [{ id, text: element.originalText }] : [];
    });
    setSearching(true);
    setResults(null);
    setError(null);
    try {
      const outcome = await requestTextMatches(
        app.ownerWindow,
        {
          texts: sources.map(({ text }) => text),
          query: { pattern, regex, flags },
        },
        current.signal,
      );
      if (!outcome || current.signal.aborted) {
        return;
      }
      if ("error" in outcome) {
        setError(t("textSearch.invalid", { message: outcome.error }));
        return;
      }
      const { matches } = outcome;
      const sourceIndex = after
        ? sources.findIndex(({ id }) => id === after.id)
        : -1;
      const nextIndex =
        after && sourceIndex >= 0
          ? matches.findIndex(
              (match) =>
                match.sourceIndex > sourceIndex ||
                (match.sourceIndex === sourceIndex &&
                  match.from >= after.offset),
            )
          : 0;
      setResults({ sources, matches, index: Math.max(0, nextIndex) });
    } catch {
      if (!current.signal.aborted) {
        setError(t("textSearch.searchFailed"));
      }
    } finally {
      if (!current.signal.aborted) {
        setSearching(false);
      }
    }
  };

  const active = results?.matches[results.index];
  const source = results && active ? results.sources[active.sourceIndex] : null;
  const step = (direction: number) => {
    setResults((current) =>
      current?.matches.length
        ? {
            ...current,
            index:
              (current.index + direction + current.matches.length) %
              current.matches.length,
          }
        : current,
    );
  };
  const replace = (all: boolean) => {
    if (!results || !active || !source) {
      return;
    }
    const outcome = replaceTextMatches(
      app,
      results.sources,
      all ? results.matches : [active],
      replacement,
      regex,
    );
    if (!outcome) {
      invalidateSearch();
      setError(t("textSearch.changed"));
      return;
    }
    setReplaced(outcome.count);
    if (all || outcome.count) {
      void find(
        all ? undefined : { id: source.id, offset: outcome.nextOffset },
      );
    } else {
      step(1);
    }
  };

  const close = () => {
    app.setOpenDialog(null);
    app.focusContainer();
  };

  return (
    <Dialog
      title={t("textSearch.title")}
      size="small"
      className="text-find-replace"
      onCloseRequest={close}
    >
      <form
        className="text-find-replace__form"
        onSubmit={(event) => {
          event.preventDefault();
          if (pattern && !searching) {
            setReplaced(null);
            void find();
          }
        }}
      >
        <label className="text-find-replace__field">
          {t("textSearch.find")}
          <input
            type="text"
            value={pattern}
            spellCheck={false}
            autoComplete="off"
            onChange={(event) => {
              setPattern(event.currentTarget.value);
              invalidateSearch();
            }}
          />
        </label>
        <div className="text-find-replace__options">
          <label>
            <input
              type="checkbox"
              checked={regex}
              onChange={(event) => {
                setRegex(event.currentTarget.checked);
                invalidateSearch();
              }}
            />
            {t("textSearch.regex")}
          </label>
          {regex && (
            <label>
              {t("textSearch.flags")}
              <input
                type="text"
                value={flags}
                placeholder="i"
                spellCheck={false}
                autoComplete="off"
                onChange={(event) => {
                  setFlags(event.currentTarget.value);
                  invalidateSearch();
                }}
              />
            </label>
          )}
        </div>
        <label className="text-find-replace__field">
          {t("textSearch.replacement")}
          <textarea
            rows={2}
            spellCheck={false}
            value={replacement}
            onChange={(event) => setReplacement(event.currentTarget.value)}
          />
        </label>
        <div className="text-find-replace__buttons">
          <button
            type="submit"
            className="excalidraw-button"
            disabled={!pattern || searching}
          >
            {t("textSearch.find")}
          </button>
          <Button onSelect={() => step(-1)} disabled={!active}>
            {t("textSearch.previous")}
          </Button>
          <Button onSelect={() => step(1)} disabled={!active}>
            {t("textSearch.next")}
          </Button>
        </div>
      </form>
      <div className="text-find-replace__status" aria-live="polite">
        {t("textSearch.scope", { count: elementIds.length })}
        {searching && <span>{t("textSearch.searching")}</span>}
        {results && (
          <span>
            {active
              ? t("textSearch.position", {
                  current: results.index + 1,
                  count: results.matches.length,
                })
              : t("textSearch.none")}
          </span>
        )}
        {replaced !== null && (
          <span>{t("textSearch.replaced", { count: replaced })}</span>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {active && source && (
        <div className="text-find-replace__preview">
          {active.from > 48 && "…"}
          {source.text.slice(Math.max(0, active.from - 48), active.from)}
          <mark>
            {source.text.slice(
              active.from,
              Math.min(active.to, active.from + 160),
            ) || "│"}
          </mark>
          {active.to - active.from > 160 && "…"}
          {source.text.slice(active.to, active.to + 48)}
          {source.text.length > active.to + 48 && "…"}
        </div>
      )}
      <div className="text-find-replace__buttons text-find-replace__footer">
        <FilledButton color="muted" variant="outlined" onClick={close}>
          {t("buttons.close")}
        </FilledButton>
        <FilledButton
          variant="outlined"
          onClick={() => replace(false)}
          disabled={!active}
        >
          {t("textSearch.replace")}
        </FilledButton>
        <FilledButton onClick={() => replace(true)} disabled={!active}>
          {t("textSearch.replaceAll")}
        </FilledButton>
      </div>
    </Dialog>
  );
};
