import {resetEdit, beautifyEdit} from "./editor-actions.mjs";
import {insertion} from "./insertion.mjs";
import {lintGutter} from "@codemirror/lint";
import {sourceErrors,errorLines,errorTransaction} from "./diagnostics.mjs";
import {basicSetup} from "codemirror";
import {EditorState, Compartment, Prec} from "@codemirror/state";
import {EditorView, keymap} from "@codemirror/view";
import {editorTabKey, editorBackspaceKey} from "./editor-tab.mjs";
import {indentUnit} from "@codemirror/language";
import {cpp} from "@codemirror/lang-cpp";
import {java} from "@codemirror/lang-java";
import {python} from "@codemirror/lang-python";
import {javascript} from "@codemirror/lang-javascript";
import {oneDark} from "@codemirror/theme-one-dark";

export function createEditor(parent, onChange) {
  const syntax = new Compartment(), theme = new Compartment(), editable = new Compartment();
  const modes = {cpp, c: cpp, java, python, javascript};
  const appearance = EditorView.theme({
    "&": {height: "100%", fontSize: "13px"},
    ".cm-scroller": {overflow: "auto", fontFamily: "Consolas, monospace"},
    ".cm-content": {minHeight: "240px"}
  });
  let errors = [];
  let view, replacing = false;
  function load(code, language, dark, enabled) {
    errors = [];
    // Fresh state resets undo history, so Undo cannot restore another problem's code.
    const state = EditorState.create({doc: code, extensions: [
      basicSetup, appearance, lintGutter(), errorLines, keymap.of([editorTabKey]), Prec.high(keymap.of([editorBackspaceKey])),
      indentUnit.of("    "), EditorState.tabSize.of(4), syntax.of(modes[language]?.() ?? []),
      theme.of(dark ? oneDark : []), editable.of([EditorState.readOnly.of(!enabled), EditorView.editable.of(enabled)]),
      EditorView.updateListener.of(update => {
        if (update.docChanged && !replacing) onChange(update.state.doc.toString());
      })
    ]});
    replacing = true;
    try { if (view) view.setState(state); else view = new EditorView({state, parent}); }
    finally { replacing = false; }
  }
  load("", "cpp", false, false);
  return {
    load, setTheme: dark => view.dispatch({effects: theme.reconfigure(dark ? oneDark : [])}),
    setEnabled: enabled => view.dispatch({effects: editable.reconfigure([EditorState.readOnly.of(!enabled), EditorView.editable.of(enabled)])}),
    showErrors(result) {
      if (!errors.length && !result) return;
      errors = sourceErrors(view.state.doc,result);
      const current = errors;
      // Draft edits notify the panel inside an active CodeMirror update.
      queueMicrotask(() => {
        if (errors === current) view.dispatch(...errorTransaction(view.state,current));
      });
      return errors.length ? view.state.doc.lineAt(errors[0].from).number : null;
    },
    jumpToError() {
      if (!errors.length) return;
      view.dispatch({selection:{anchor:errors[0].from},scrollIntoView:true});
      view.focus();
    },
    selection() {
      const {from,to} = view.state.selection.main;
      return view.state.sliceDoc(from,to);
    },
    insert(code) {
      if (!view.state.readOnly) view.dispatch(insertion(view.state,code));
    },
    reset(code) {
      const edit=resetEdit(view.state,code);
      if (edit) view.dispatch(edit);
      view.focus();
    },
    beautify() {
      const edit=beautifyEdit(view.state);
      if (edit) view.dispatch(edit);
      view.focus();
    },
    getCode: () => view.state.doc.toString(),
    requestMeasure: () => view.requestMeasure(),
    focus: () => view.focus()
  };
}


