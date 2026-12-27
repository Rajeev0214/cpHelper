import assert from "node:assert/strict";
import {EditorState, EditorSelection} from "@codemirror/state";
import {indentUnit} from "@codemirror/language";
import {editorTabKey, editorBackspaceKey} from "../src/editor-tab.mjs";
import {deleteCharBackward} from "@codemirror/commands";

function editor(doc, selection, extra=[]) {
  let state = EditorState.create({doc, selection, extensions:[indentUnit.of("    "),EditorState.allowMultipleSelections.of(true),...extra]});
  const target={get state(){return state},dispatch(transaction){state=transaction.state}};
  return target;
}
let e=editor("    hello",{anchor:9});
assert(editorTabKey.run(e));
assert.equal(e.state.doc.toString(),"    hello    ");
assert.equal(e.state.selection.main.head,13);
assert(editorBackspaceKey.run(e));
assert.equal(e.state.doc.toString(),"    hello");
assert.equal(e.state.selection.main.head,9);

e=editor("hello",{anchor:2});
editorTabKey.run(e);
assert.equal(e.state.doc.toString(),"he    llo");
assert.equal(e.state.selection.main.head,6);
assert(editorBackspaceKey.run(e));
assert.equal(e.state.doc.toString(),"hello");
assert.equal(e.state.selection.main.head,2);

e=editor("first\nsecond",{anchor:0,head:12});
editorTabKey.run(e);
assert.equal(e.state.doc.toString(),"    first\n    second");
editorTabKey.shift(e);
assert.equal(e.state.doc.toString(),"first\nsecond");

e=editor("a\nb",EditorSelection.create([EditorSelection.cursor(1),EditorSelection.cursor(3)]));
editorTabKey.run(e);
assert.equal(e.state.doc.toString(),"a    \nb    ");
assert(editorBackspaceKey.run(e));
assert.equal(e.state.doc.toString(),"a\nb");

e=editor("x        ",{anchor:9});
assert(editorBackspaceKey.run(e));
assert.equal(e.state.doc.toString(),"x    ");
assert(editorBackspaceKey.run(e));
assert.equal(e.state.doc.toString(),"x");
e=editor("x  ",{anchor:3});
assert.equal(editorBackspaceKey.run(e),false);
deleteCharBackward(e);
assert.equal(e.state.doc.toString(),"x ");
e=editor("hello",{anchor:5});
assert.equal(editorBackspaceKey.run(e),false);
deleteCharBackward(e);
assert.equal(e.state.doc.toString(),"hell");
e=editor("a    \nbc",EditorSelection.create([EditorSelection.cursor(5),EditorSelection.cursor(8)]));
assert(editorBackspaceKey.run(e));
assert.equal(e.state.doc.toString(),"a\nb");
e=editor("a    ",{anchor:1,head:5});
assert.equal(editorBackspaceKey.run(e),false);
deleteCharBackward(e);
assert.equal(e.state.doc.toString(),"a");

e=editor("hello",{anchor:5},[EditorState.readOnly.of(true)]);
assert.equal(editorTabKey.run(e),false);
assert.equal(e.state.doc.toString(),"hello");
e=editor("a    ",{anchor:5},[EditorState.readOnly.of(true)]);
assert.equal(editorBackspaceKey.run(e),false);
assert.equal(e.state.doc.toString(),"a    ");
console.log("PASS: Tab inserts four spaces at the caret; Backspace deletes the full soft tab, including inline and multi-cursor edits; normal deletion, block selection and read-only remain intact.");

import {sourceErrors,errorLines,errorTransaction} from '../src/diagnostics.mjs';
import {diagnosticCount, lintGutter} from '@codemirror/lint';
let state=EditorState.create({doc:'int main(){\n  cout << missing;\n}',extensions:[errorLines,lintGutter()]});
const parse=(compile_output)=>sourceErrors(state.doc,{status:{id:6},compile_output});
const errors=parse('C:\\tmp\\main.cpp:2:11: error: missing was not declared\n/usr/include/helper.h:1:3: error: unrelated\nmain.cpp:34:1: error: invalid\nmain.cpp:2:11: error: missing was not declared');
assert.equal(errors.length,1);
assert.equal(state.sliceDoc(errors[0].from,errors[0].to),'missing');
state=state.update(...errorTransaction(state,errors)).state;
assert.equal(state.field(errorLines).size,1);
assert.equal(diagnosticCount(state),1);
state=state.update(...errorTransaction(state,[])).state;
assert.equal(state.field(errorLines).size,0);
assert.equal(diagnosticCount(state),0);
assert.equal(parse('Main.java:2: error: cannot find symbol')[0].from,state.doc.line(2).from+2);
assert.equal(parse('main.c:3:1: error: expected semicolon')[0].source,'Line 3');
assert.equal(sourceErrors(state.doc,{status:{id:11},stderr:'File "main.py", line 2\nNameError: unknown'})[0].message,'NameError: unknown');
assert.equal(sourceErrors(state.doc,{status:{id:11},stderr:'Segmentation fault'}).length,0);
assert.equal(sourceErrors(state.doc,{status:{id:3},stderr:'main.cpp:1: error: example'}).length,0);
console.log('PASS: source diagnostics, line highlights, clearing and missing locations');

assert.equal(sourceErrors(state.doc,{status:{id:7},stderr:'#0 0xab in build /tmp/main.cpp:2:11'})[0].from,state.doc.line(2).from+10);
assert.equal(sourceErrors(state.doc,{status:{id:7},message:'Exit code 3221225477'}).length,0);
