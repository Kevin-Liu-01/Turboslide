// The CodeMirror 6 editor behind the source drawer: JSON mode, the parse linter, history, the
// standard keys, and JSON Schema completion from the slide schema. Its colours are the chrome's
// tokens, set through EditorView.theme, so it follows the chrome's appearance. SourceDrawer.tsx
// mounts it in an effect and talks to the handle.
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
} from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { json, jsonParseLinter } from '@codemirror/lang-json';
import {
  HighlightStyle,
  bracketMatching,
  indentOnInput,
  indentUnit,
  syntaxHighlighting,
} from '@codemirror/language';
import { linter, lintKeymap, setDiagnostics } from '@codemirror/lint';
import type { Diagnostic } from '@codemirror/lint';
import { Compartment, EditorState } from '@codemirror/state';
import {
  EditorView,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import { tags } from '@lezer/highlight';

import type { Issue } from '@turboslide/schema/validate';

import type { JsonSchema } from './schema-completion';
import { rangeOfPointer, schemaCompletionSource, slideJsonSchema } from './schema-completion';

export type SourceEditorOptions = {
  text: string;
  onChange: (text: string) => void;
  /** the JSON Schema completions come from; the slide schema by default */
  schema?: JsonSchema;
  readOnly?: boolean;
  /** Cmd Enter or Ctrl Enter */
  onApply?: () => void;
};

export type SourceEditor = {
  getText: () => string;
  /** replaces the whole text; the change is one undo step */
  setText: (text: string) => void;
  /** marks validation issues at their pointers; an empty list clears them */
  setIssues: (issues: ReadonlyArray<Issue>) => void;
  setReadOnly: (readOnly: boolean) => void;
  focus: () => void;
  destroy: () => void;
};

/* The interface face for the line numbers and the plates, the mono stack for the text. */
const theme = EditorView.theme({
  '&': {
    color: 'var(--pt-ink)',
    backgroundColor: 'transparent',
    fontSize: 'var(--pt-fs)',
    height: '100%',
  },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': {
    fontFamily: 'var(--pt-mono)',
    lineHeight: '1.6',
  },
  '.cm-content': { padding: '4px 0 16px', caretColor: 'var(--pt-ink)' },
  '.cm-line': { padding: '0 16px 0 8px' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--pt-ink)', borderLeftWidth: '2px' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection':
    { backgroundColor: 'color-mix(in oklab, var(--pt-accent) 24%, transparent)' },
  '.cm-activeLine': { backgroundColor: 'var(--pt-tone)' },
  '.cm-gutters': {
    backgroundColor: 'var(--pt-paper)',
    color: 'var(--pt-dim)',
    border: 'none',
    fontFamily: 'var(--pt-text)',
    fontVariantNumeric: 'var(--pt-numerals)',
  },
  '.cm-lineNumbers .cm-gutterElement': { padding: '0 8px 0 20px', minWidth: '48px' },
  '.cm-activeLineGutter': { backgroundColor: 'var(--pt-tone)', color: 'var(--pt-ink)' },
  '&.cm-focused .cm-matchingBracket': { backgroundColor: 'var(--pt-tone-3)', outline: 'none' },
  '.cm-tooltip': {
    border: 'none',
    overflow: 'hidden',
    padding: '6px',
    backgroundColor: 'var(--pt-paper)',
    color: 'var(--pt-ink)',
    fontFamily: 'var(--pt-text)',
    fontSize: 'var(--pt-fs)',
    borderRadius: 'var(--pt-radius)',
    boxShadow: 'var(--pt-lift)',
  },
  '.cm-tooltip.cm-tooltip-autocomplete > ul': { fontFamily: 'var(--pt-text)' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li': {
    padding: '6px 10px',
    borderRadius: 'var(--pt-radius-sm)',
  },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]': {
    backgroundColor: 'var(--pt-tone-2)',
    color: 'var(--pt-ink)',
  },
  '.cm-tooltip.cm-tooltip-autocomplete .cm-completionDetail': {
    color: 'var(--pt-dim)',
    fontStyle: 'normal',
    marginLeft: '10px',
  },
  '.cm-completionIcon': { display: 'none' },
  '.cm-tooltip.cm-completionInfo': { color: 'var(--pt-ink-2)', padding: '10px 12px' },
  '.cm-diagnostic, .cm-diagnostic-error': {
    borderLeft: 'none',
    padding: '6px 10px',
    fontFamily: 'var(--pt-text)',
  },
  '.cm-lintRange-error': {
    backgroundImage: 'none',
    textDecoration: 'underline wavy var(--pt-status-refused)',
    textUnderlineOffset: '3px',
  },
  '.cm-panels': { backgroundColor: 'var(--pt-paper)', color: 'var(--pt-ink)' },
  '.cm-panels.cm-panels-bottom': { borderTop: 'none' },
});

/* keys in ink, strings quieter, literals in the accent, punctuation faint */
const highlight = HighlightStyle.define([
  { tag: tags.propertyName, color: 'var(--pt-ink)' },
  { tag: tags.string, color: 'var(--pt-ink-2)' },
  { tag: [tags.number, tags.bool, tags.null], color: 'var(--pt-accent)' },
  { tag: [tags.punctuation, tags.separator, tags.bracket], color: 'var(--pt-dim)' },
  { tag: tags.invalid, textDecoration: 'underline wavy var(--pt-status-refused)' },
]);

/** An Issue's text range, or the first line when its pointer is not in the text. */
function diagnosticFor(view: EditorView, issue: Issue): Diagnostic {
  const range = rangeOfPointer(view.state, issue.pointer) ?? {
    from: 0,
    to: view.state.doc.line(1).to,
  };
  return {
    from: range.from,
    to: Math.max(range.to, range.from),
    severity: issue.severity === 3 ? 'error' : issue.severity === 2 ? 'warning' : 'info',
    message: issue.pointer === '' ? issue.message : `${issue.pointer}: ${issue.message}`,
    source: 'validateSlide',
  };
}

/** Mounts the editor into `parent` and returns its handle. */
export function createSourceEditor(
  parent: HTMLElement,
  options: SourceEditorOptions,
): SourceEditor {
  const readOnly = new Compartment();
  const state = EditorState.create({
    doc: options.text,
    extensions: [
      lineNumbers(),
      highlightActiveLineGutter(),
      highlightSpecialChars(),
      history(),
      drawSelection(),
      indentOnInput(),
      indentUnit.of('  '),
      EditorState.tabSize.of(2),
      bracketMatching(),
      closeBrackets(),
      highlightActiveLine(),
      EditorView.lineWrapping,
      json(),
      linter(jsonParseLinter()),
      autocompletion({ override: [schemaCompletionSource(options.schema ?? slideJsonSchema())] }),
      syntaxHighlighting(highlight),
      theme,
      readOnly.of(EditorState.readOnly.of(options.readOnly ?? false)),
      keymap.of([
        ...(options.onApply
          ? [
              {
                key: 'Mod-Enter',
                run: () => {
                  options.onApply?.();
                  return true;
                },
              },
            ]
          : []),
        ...closeBracketsKeymap,
        ...defaultKeymap,
        ...historyKeymap,
        ...completionKeymap,
        ...lintKeymap,
        indentWithTab,
      ]),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) options.onChange(update.state.doc.toString());
      }),
    ],
  });
  const view = new EditorView({ state, parent });
  return {
    getText: () => view.state.doc.toString(),
    setText(text) {
      const current = view.state.doc.toString();
      if (current === text) return;
      view.dispatch({ changes: { from: 0, to: current.length, insert: text } });
    },
    setIssues(issues) {
      view.dispatch(
        setDiagnostics(
          view.state,
          issues.map((issue) => diagnosticFor(view, issue)),
        ),
      );
    },
    setReadOnly(value) {
      view.dispatch({ effects: readOnly.reconfigure(EditorState.readOnly.of(value)) });
    },
    focus: () => view.focus(),
    destroy: () => view.destroy(),
  };
}
