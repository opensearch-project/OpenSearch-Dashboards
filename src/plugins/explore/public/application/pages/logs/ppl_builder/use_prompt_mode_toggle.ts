/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef } from 'react';
import type { LogsBuilderMode } from '../logs_query_panel_mode';

interface PromptModeToggleOptions {
  handleModeChange: (mode: LogsBuilderMode) => void;
  /** The editor is in Prompt mode (natural language). */
  isPromptMode: boolean;
  /** The AI can be used with this dataset. */
  promptAvailable: boolean;
  /** Puts the editor in Prompt mode, as the Ask AI link did. */
  enterPrompt: () => void;
  /** Puts the editor back on the query, as choosing PPL in the language picker does. */
  leavePrompt: () => void;
}

/**
 * What the Code / Builder / Prompt toggle does with a choice.
 *
 * Prompt is the editor's own mode, so the toggle shows it as the one on while the editor is in it,
 * and in step with the language picker (PPL or AI). Code and Builder go back to the query first,
 * then to the one chosen, once the query is the editor's text again.
 */
export const usePromptModeToggle = ({
  handleModeChange,
  isPromptMode,
  promptAvailable,
  enterPrompt,
  leavePrompt,
}: PromptModeToggleOptions) => {
  // The mode chosen while in Prompt, applied once the editor is back on the query.
  const pending = useRef<LogsBuilderMode | null>(null);

  useEffect(() => {
    if (isPromptMode || !pending.current) return;
    const timer = setTimeout(() => {
      const next = pending.current;
      pending.current = null;
      if (next) handleModeChange(next);
    });
    return () => clearTimeout(timer);
  }, [isPromptMode, handleModeChange]);

  const onChange = useCallback(
    (next: LogsBuilderMode) => {
      if (isPromptMode) {
        pending.current = next;
        leavePrompt();
      } else {
        handleModeChange(next);
      }
    },
    [isPromptMode, handleModeChange, leavePrompt]
  );

  // Kept on offer while in Prompt, even if a later check of the AI fails, so there is a way back.
  const prompt =
    promptAvailable || isPromptMode ? { selected: isPromptMode, onSelect: enterPrompt } : undefined;

  return { prompt, onChange };
};
