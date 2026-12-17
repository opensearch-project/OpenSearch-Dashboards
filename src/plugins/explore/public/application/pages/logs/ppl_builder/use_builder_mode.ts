/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { i18n } from '@osd/i18n';
import type { SourceTypeVisualBuilder } from '../../../../services/source_type_registry';
import type { PPLBuilderState } from './types';
import type { LogsBuilderMode } from '../logs_query_panel_mode';

// Fold out EOL/whitespace so an untouched Monaco round-trip isn't mistaken for
// an edit in handleModeChange, which would fall into the lossy parse path.
const normalizeQueryText = (text: string) => text.replace(/\r\n?/g, '\n').trim();

/** The query editor the Code mode shows. Each plugin supplies its own, from its own hooks. */
export interface BuilderModeEditor {
  /** Monaco editor instance ref (null until the editor mounts). */
  editorRef: {
    current: {
      getValue: () => string;
      onDidChangeModelContent: (listener: () => void) => { dispose: () => void };
    } | null;
  };
  getEditorText: () => string;
  setEditorText: (text: string) => void;
}

/** The slice of the query string manager the builder writes its draft to. */
export interface BuilderQueryStringManager {
  getQuery: () => any;
  setQuery: (query: any) => void;
}

export interface UseBuilderModeOptions {
  /** The language the builder writes and reads (PPL's, or a source's own). */
  language: SourceTypeVisualBuilder;
  /** The last-run query in Redux; changes when the query changes from outside the panel. */
  reduxQuery: string;
  isPromptMode: boolean;
  /** No builder exists for the active language: the editor stays in Code. */
  isCodeOnlyLanguage: boolean;
  /** Workspace setting: only the builder is editable. */
  builderOnlyMode?: boolean;
  editor: BuilderModeEditor;
  queryString: BuilderQueryStringManager;
  /** Called when a builder edit changes the draft, so the page can mark the editor dirty. */
  onDraftChange: () => void;
}

/**
 * State for a query panel with a Code / Builder toggle, shared by the Logs, Traces and Agent
 * Traces pages.
 *
 * The QueryStringManager draft (NOT Redux) is the working source of truth while editing.
 * Builder edits deliberately do NOT dispatch a query-state change: the Redux query string is the
 * results cacheKey, so mutating it per keystroke re-keys results and blanks the table/histogram
 * until the next run.
 */
export const useBuilderMode = ({
  language: builderLanguage,
  reduxQuery,
  isPromptMode,
  isCodeOnlyLanguage,
  builderOnlyMode = false,
  editor: { editorRef, getEditorText, setEditorText },
  queryString,
  onDraftChange,
}: UseBuilderModeOptions) => {
  // For effects that must parse with the language of the render that triggered them.
  const builderLanguageRef = useRef(builderLanguage);
  builderLanguageRef.current = builderLanguage;

  // PPL's parse captures the `source = <index>` clause into state.sourceClause and its
  // build re-emits it, so it round-trips without being an editable field.
  const initialParse = useMemo(() => builderLanguage.parse(reduxQuery), []); // eslint-disable-line react-hooks/exhaustive-deps

  // Always open in Code; Builder is opt-in via the mode toggle. Builder-only mode
  // is the exception: the effect below forces a representable query into Builder
  // once the (async) workspace setting resolves.
  const [mode, setMode] = useState<LogsBuilderMode>('code');

  // Seed handed to PPLBuilder on (re)mount; only re-seeded deliberately (external
  // change, mode toggle), not per keystroke, so builder edits don't re-render.
  const [builderState, setBuilderState] = useState<PPLBuilderState>(initialParse.state);
  // Builder's live state, in a ref so per-keystroke edits don't re-render.
  const builderStateRef = useRef(initialParse.state);
  // Bumped on re-seed so PPLBuilder remounts and picks up the new initialState.
  const [builderKey, setBuilderKey] = useState(0);

  // Live code-editor text, so the Builder toggle can enable/disable itself.
  const [liveCodeText, setLiveCodeText] = useState(reduxQuery);

  // Builder's most recent built query, used to seed the code editor on a
  // Builder -> Code toggle without pushing to Redux (which would re-key results).
  const builderQueryRef = useRef(reduxQuery);
  // Snapshot of builder state on a Builder -> Code toggle, keyed by the query it
  // compiled to. build is lossy (fieldless metric, `auto` span, stale sort
  // don't survive parse(build(state))), so on Code -> Builder we restore this
  // verbatim iff the code is unchanged, else fall back to parsing the new text.
  const preservedBuilderRef = useRef<{ query: string; state: PPLBuilderState } | null>(null);
  // Text to push into the code editor once it mounts after a Builder -> Code
  // toggle (the shared editor otherwise mounts with the last-run Redux query).
  const pendingCodeSeedRef = useRef<string | null>(null);

  const reseedBuilder = useCallback((next: PPLBuilderState) => {
    builderStateRef.current = next;
    setBuilderState(next);
    setBuilderKey((k) => k + 1);
  }, []);

  const lastDispatchedRef = useRef(reduxQuery);
  // Mirror of `mode` for the external-sync effect, kept out of its deps so a mode
  // toggle doesn't re-run it and reset the in-progress builder draft.
  const modeRef = useRef(mode);
  modeRef.current = mode;

  // Reflect external query changes (dataset switch, saved-query load, AI, clear)
  // into the builder. We never auto-flip Code -> Builder; while in Builder we
  // reseed it, or force Code when the new query becomes unrepresentable.
  useEffect(() => {
    if (reduxQuery === lastDispatchedRef.current) return;
    lastDispatchedRef.current = reduxQuery;
    builderQueryRef.current = reduxQuery;
    setLiveCodeText(reduxQuery);

    if (modeRef.current === 'builder') {
      const parsed = builderLanguageRef.current.parse(reduxQuery);
      if (parsed.canBuild) {
        reseedBuilder(parsed.state);
      } else {
        setMode('code');
      }
    }
    // In Code mode we stay in Code; the toggle stays available when canBuild.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduxQuery]);

  // A switch to another language with the same query text (the query change is handled above):
  // re-read the builder's query in the new language, so the builder never rewrites it into that
  // language unasked. Code when the new language can't show it.
  // The builder keeps the language it was seeded with until this has run: given the new one
  // first, it would build its rows in that language and report that query before the re-read.
  const [mountedBuilderLanguage, setMountedBuilderLanguage] = useState(builderLanguage);
  useEffect(() => {
    if (builderLanguage === mountedBuilderLanguage) return;
    setMountedBuilderLanguage(builderLanguage);
    // Rows saved under the old language aren't restored under this one, even for the same text.
    preservedBuilderRef.current = null;
    if (modeRef.current !== 'builder') return;
    const parsed = builderLanguage.parse(builderQueryRef.current);
    if (parsed.canBuild) {
      reseedBuilder(parsed.state);
    } else {
      setMode('code');
    }
  }, [builderLanguage, mountedBuilderLanguage, reseedBuilder]);

  // Keep builder output in the QueryStringManager (NOT Redux) so TopNav's submit
  // reads it via queryString.getQuery().query, keeping the results cacheKey stable.
  const onBuilderChange = useCallback(
    (query: string, state: PPLBuilderState) => {
      builderStateRef.current = state;
      builderQueryRef.current = query;
      if (query === lastDispatchedRef.current) return;
      lastDispatchedRef.current = query;
      setEditorText(query);
      const currentQuery = queryString.getQuery();
      queryString.setQuery({ ...currentQuery, query });
      onDraftChange();
    },
    [setEditorText, queryString, onDraftChange]
  );

  // Track live code text and seed the editor with the builder draft on a
  // Builder -> Code toggle, using rAF to wait for the shared editor to mount.
  useEffect(() => {
    if (mode !== 'code' || isPromptMode) return;
    let rafId = 0;
    let disposable: { dispose: () => void } | undefined;
    const attach = () => {
      const monacoEditor = editorRef.current;
      if (monacoEditor) {
        const seed = pendingCodeSeedRef.current;
        if (seed !== null) {
          pendingCodeSeedRef.current = null;
          if (monacoEditor.getValue() !== seed) setEditorText(seed);
          setLiveCodeText(seed);
        } else {
          setLiveCodeText(monacoEditor.getValue());
        }
        disposable = monacoEditor.onDidChangeModelContent(() =>
          setLiveCodeText(monacoEditor.getValue())
        );
        return;
      }
      rafId = requestAnimationFrame(attach);
    };
    attach();
    return () => {
      cancelAnimationFrame(rafId);
      disposable?.dispose();
    };
  }, [mode, isPromptMode, editorRef, setEditorText]);

  const canSwitchToBuilder = useMemo(
    () => builderLanguage.parse(liveCodeText).canBuild,
    [builderLanguage, liveCodeText]
  );

  const handleModeChange = useCallback(
    (newMode: LogsBuilderMode) => {
      if (newMode === mode) return;
      if (newMode === 'code') {
        // Snapshot the full builder state so partial work survives an unedited
        // round-trip back (the parse(build(state)) path is lossy).
        const codeSeed = builderQueryRef.current;
        pendingCodeSeedRef.current = codeSeed;
        preservedBuilderRef.current = {
          query: codeSeed,
          state: builderStateRef.current,
        };
        setMode('code');
        return;
      }
      // Code -> Builder: parse the LIVE editor text so in-progress edits carry in.
      const text = getEditorText() || liveCodeText;
      // If the code is byte-for-byte the builder's last output, restore the
      // preserved state verbatim rather than its lossy re-parse.
      const preserved = preservedBuilderRef.current;
      if (preserved && normalizeQueryText(preserved.query) === normalizeQueryText(text)) {
        builderQueryRef.current = text;
        reseedBuilder(preserved.state);
        setMode('builder');
        return;
      }
      const parsed = builderLanguage.parse(text);
      if (!parsed.canBuild) return;
      builderQueryRef.current = text;
      reseedBuilder(parsed.state);
      setMode('builder');
    },
    [mode, getEditorText, liveCodeText, reseedBuilder, builderLanguage]
  );

  const builderDisabled = mode === 'code' && !canSwitchToBuilder;

  const modeToggleTooltip = builderDisabled
    ? i18n.translate('explore.logsQueryPanel.cannotSwitchToBuilder', {
        defaultMessage:
          'This query cannot be represented in Builder mode. Simplify it or use Code mode.',
      })
    : undefined;

  const showBuilder = mode === 'builder' && !isPromptMode && !isCodeOnlyLanguage;

  // builderOnlyMode resolves asynchronously (workspace-scoped setting read), so the
  // mode initializer above runs before it's known. Once it's on, a representable
  // query must open in the builder.
  useEffect(() => {
    if (builderOnlyMode && mode === 'code' && canSwitchToBuilder) {
      handleModeChange('builder');
    }
  }, [builderOnlyMode, mode, canSwitchToBuilder, handleModeChange]);

  return {
    mode,
    showBuilder,
    builderKey,
    builderState,
    mountedBuilderLanguage,
    builderQueryRef,
    onBuilderChange,
    handleModeChange,
    builderDisabled,
    modeToggleTooltip,
  };
};
