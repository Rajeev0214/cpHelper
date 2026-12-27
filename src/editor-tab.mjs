import {indentMore, indentLess, deleteCharBackward} from "@codemirror/commands";
import {indentUnit} from "@codemirror/language";
import {EditorSelection} from "@codemirror/state";

// A caret inserts spaces exactly where it is. A selection indents its lines.
export function insertIndentAtCursor({state, dispatch}) {
  if (state.readOnly) return false;
  if (state.selection.ranges.some(range => !range.empty)) {
    return indentMore({state, dispatch});
  }
  dispatch(state.update(state.replaceSelection(state.facet(indentUnit)), {
    scrollIntoView: true,
    userEvent: "input.indent"
  }));
  return true;
}

export const editorTabKey = {key: "Tab", run: insertIndentAtCursor, shift: indentLess};

// Unlike CodeMirror's built-in indent deletion (leading whitespace only),
// undo a soft-tab immediately before the caret anywhere on the line.
export function deleteIndentAtCursor({state, dispatch}) {
  if (state.readOnly) return false;
  const unit=state.facet(indentUnit);
  const matches=range=>range.empty && range.head-unit.length>=state.doc.lineAt(range.head).from && state.sliceDoc(range.head-unit.length,range.head)===unit;
  if (!unit.length || !state.selection.ranges.some(matches)) return false;
  const changes=state.changeByRange(range=>{
    if(matches(range)){
      const from=range.head-unit.length;
      return {changes:{from,to:range.head},range:EditorSelection.cursor(from)};
    }
    // Preserve normal selection/character deletion at other carets in a mixed
    // multi-cursor edit, including graphemes and partial leading indentation.
    const single=state.update({selection:EditorSelection.create([range])}).state;
    let deletion;
    deleteCharBackward({state:single,dispatch:transaction=>{deletion=transaction;}});
    return deletion?{changes:deletion.changes,range:deletion.newSelection.main}:{range};
  });
  dispatch(state.update(changes,{scrollIntoView:true,userEvent:"delete.backward"}));
  return true;
}

export const editorBackspaceKey={key:"Backspace",run:deleteIndentAtCursor};
