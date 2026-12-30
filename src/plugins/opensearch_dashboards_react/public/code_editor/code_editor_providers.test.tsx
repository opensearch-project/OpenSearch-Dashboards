/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

// CodeEditor's language providers with the real Monaco engine and React 18's concurrent root (the
// global jest setup mocks @osd/monaco; this file uses the real one). Monaco keeps providers per
// language, not per editor, so a provider registered twice shows every suggestion twice. Each test
// uses its own language id: Monaco reports a language's first use only once per page.
import 'jest-canvas-mock';
import { Suspense } from 'react';
import { act, render } from '@testing-library/react';

jest.mock('@osd/monaco', () => jest.requireActual('@osd/monaco'));

import { monaco } from '@osd/monaco';
import { CodeEditor } from './code_editor';

/** Completion providers Monaco holds right now, per language (registrations not yet disposed). */
const liveCompletionProviders = new Map<string, number>();
const realRegister = monaco.languages.registerCompletionItemProvider;
const setLanguageConfiguration = jest.spyOn(monaco.languages, 'setLanguageConfiguration');

beforeAll(() => {
  jest
    .spyOn(monaco.languages, 'registerCompletionItemProvider')
    .mockImplementation((selector, provider) => {
      const language = String(selector);
      const disposable = realRegister(selector, provider);
      liveCompletionProviders.set(language, (liveCompletionProviders.get(language) ?? 0) + 1);
      let disposed = false;
      return {
        dispose: () => {
          if (!disposed) {
            disposed = true;
            liveCompletionProviders.set(language, liveCompletionProviders.get(language)! - 1);
          }
          disposable.dispose();
        },
      };
    });
});

afterAll(() => jest.restoreAllMocks());

const live = (language: string) => liveCompletionProviders.get(language) ?? 0;

/** The configuration calls for `language` that Monaco accepted (it throws for an unknown id). */
const acceptedConfigurations = (language: string) =>
  setLanguageConfiguration.mock.calls.filter(
    ([id], i) => id === language && setLanguageConfiguration.mock.results[i].type === 'return'
  ).length;

let nextLanguage = 0;
/** A registered language Monaco hasn't seen an editor model of yet. */
const freshLanguage = () => {
  const id = `codeEditorProvidersTest${nextLanguage++}`;
  monaco.languages.register({ id });
  return id;
};

const suggestionProvider: monaco.languages.CompletionItemProvider = {
  provideCompletionItems: () => ({ suggestions: [] }),
};
const languageConfiguration: monaco.languages.LanguageConfiguration = {
  comments: { lineComment: '#' },
};

const editorFor = (languageId: string) => (
  <CodeEditor
    languageId={languageId}
    value="fields @timestamp"
    onChange={() => {}}
    suggestionProvider={suggestionProvider}
    languageConfiguration={languageConfiguration}
  />
);

/** A child that suspends its Suspense boundary until `release()` is called. */
const suspender = () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let open = false;
  const Gate = () => {
    if (!open) throw gate;
    return null;
  };
  return {
    Gate,
    release: async () => {
      open = true;
      release();
      await act(async () => {
        await gate;
      });
    },
  };
};

describe('CodeEditor language providers (real Monaco, React 18)', () => {
  it('registers its suggestion provider once when React discarded an earlier render of it', async () => {
    const language = freshLanguage();
    const { Gate, release } = suspender();

    // The first render of the boundary suspends on Gate: React throws away the CodeEditor it had
    // already rendered (never mounted), and renders a new one when Gate is ready.
    const { container, unmount } = render(
      <Suspense fallback={<div data-test-subj="fallback" />}>
        {editorFor(language)}
        <Gate />
      </Suspense>
    );
    expect(container.querySelector('[data-test-subj="fallback"]')).not.toBeNull();
    expect(live(language)).toBe(0);

    await release();
    expect(container.querySelector('.monaco-editor')).not.toBeNull();
    // The mounted editor's one provider, and none from the discarded render.
    expect(live(language)).toBe(1);

    unmount();
    expect(live(language)).toBe(0);
  });

  it('registers no provider for a render that React never mounts', async () => {
    const language = freshLanguage();
    const { Gate } = suspender();

    // Gate never opens: the CodeEditor is rendered but never mounted.
    const { unmount } = render(
      <Suspense fallback={null}>
        {editorFor(language)}
        <Gate />
      </Suspense>
    );

    // The language is used for the first time by another editor model.
    const container = document.createElement('div');
    document.body.appendChild(container);
    const other = monaco.editor.create(container, {
      model: monaco.editor.createModel('', language),
    });
    expect(live(language)).toBe(0);

    other.getModel()?.dispose();
    other.dispose();
    unmount();
    expect(live(language)).toBe(0);
  });

  it('registers once for a mounted editor, and sets the language configuration', () => {
    const language = freshLanguage();
    setLanguageConfiguration.mockClear();

    const { unmount } = render(editorFor(language));
    expect(live(language)).toBe(1);
    expect(setLanguageConfiguration).toHaveBeenCalledWith(language, languageConfiguration);

    unmount();
    expect(live(language)).toBe(0);
  });

  it('registers once again for an editor mounted after a first one went away (SPA remount)', () => {
    const language = freshLanguage();

    render(editorFor(language)).unmount();
    expect(live(language)).toBe(0);

    // The language was already used: Monaco won't report its first use again.
    const { unmount } = render(editorFor(language));
    expect(live(language)).toBe(1);

    unmount();
    expect(live(language)).toBe(0);
  });

  it('moves its provider to the new language when the language changes, and back', () => {
    const first = freshLanguage();
    const second = freshLanguage();

    const { rerender, unmount } = render(editorFor(first));
    expect([live(first), live(second)]).toEqual([1, 0]);

    rerender(editorFor(second));
    expect([live(first), live(second)]).toEqual([0, 1]);

    rerender(editorFor(first));
    expect([live(first), live(second)]).toEqual([1, 0]);

    unmount();
    expect([live(first), live(second)]).toEqual([0, 0]);
  });

  it('sets up a language that is registered only after the editor mounted', () => {
    const language = `codeEditorProvidersTestLate${nextLanguage++}`;
    // The configuration calls for this language that Monaco accepted (it throws for a language it
    // doesn't know, and CodeEditor swallows that while it mounts).
    const accepted = () => acceptedConfigurations(language);
    setLanguageConfiguration.mockClear();

    const { unmount } = render(editorFor(language));
    expect(accepted()).toBe(0);

    // Registering it switches the editor's model to it, which is the language's first use.
    act(() => {
      monaco.languages.register({ id: language });
    });
    expect(accepted()).toBe(1);
    expect(live(language)).toBe(1);

    unmount();
    expect(live(language)).toBe(0);
  });

  it('sets up a language registered only after the editor switched to it', () => {
    const first = freshLanguage();
    const late = `codeEditorProvidersTestLate${nextLanguage++}`;
    setLanguageConfiguration.mockClear();

    const { rerender, unmount } = render(editorFor(first));
    rerender(editorFor(late));
    // Monaco doesn't know the language yet: its configuration can't be set.
    expect(acceptedConfigurations(late)).toBe(0);
    expect([live(first), live(late)]).toEqual([0, 1]);

    // Registering it switches the editor's model to it: the listener follows the language prop.
    act(() => {
      monaco.languages.register({ id: late });
    });
    expect(acceptedConfigurations(late)).toBe(1);
    expect([live(first), live(late)]).toEqual([0, 1]);

    unmount();
    expect([live(first), live(late)]).toEqual([0, 0]);
  });

  it('keeps its provider on the current language when the language it left is first used', () => {
    const left = `codeEditorProvidersTestLate${nextLanguage++}`;
    const current = freshLanguage();

    // Mounted on a language Monaco doesn't know yet, so its first use is still to come.
    const { rerender, unmount } = render(editorFor(left));
    rerender(editorFor(current));
    expect([live(left), live(current)]).toEqual([0, 1]);

    // Another model is the first to use the language the editor left.
    monaco.languages.register({ id: left });
    const other = monaco.editor.createModel('', left);
    expect([live(left), live(current)]).toEqual([0, 1]);

    other.dispose();
    unmount();
    expect([live(left), live(current)]).toEqual([0, 0]);
  });
});
