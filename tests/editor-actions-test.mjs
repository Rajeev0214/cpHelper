import assert from 'node:assert/strict';
import {EditorState} from '@codemirror/state';
import {history,undo} from '@codemirror/commands';
import {cpp} from '@codemirror/lang-cpp';
import {python} from '@codemirror/lang-python';
import {java} from '@codemirror/lang-java';
import {javascript} from '@codemirror/lang-javascript';
import {beautifyEdit,resetEdit} from '../src/editor-actions.mjs';

for(const [mode,doc,expected] of [
  [cpp(),'   int    main   (   )   { int   x  =  3   ; foo   (  x   ,  a  [  i  ]   )   ; return    0  ; }   \n',
    'int main() {\n    int x = 3;\n    foo(x, a[i]);\n    return 0;\n}\n'],
  [cpp(),'void   f(){puts   ( "a    b" )   ;    // keep   this\n\n\n\nreturn   ;}',
    'void f() {\n    puts("a    b"); // keep   this\n\n    return;\n}'],
  [java(),'class A { void   f   (  ) { foo   (  x  )   ; } }','class A {\n    void f() {\n        foo(x);\n    }\n}'],
  [javascript(),'function    f   ( a )  { foo   (   a   )    ; }','function f(a) {\n    foo(a);\n}'],
  [python(),'def    f    (  x  ,  y  )   :   \n    return    foo   (  x   )   \n','def f(x, y):\n    return foo(x)\n'],
  [cpp(),'int main(){int x=1;x=x+2;}','int main() {\n    int x = 1;\n    x = x + 2;\n}'],
  [cpp(),'#define F(a,b) a+b\nvoid f(){puts("x,y");}','#define F(a,b) a+b\nvoid f() {\n    puts("x,y");\n}'],
  [cpp(),'void f(){for(int i=0;i<n;i++){a[i]=1;}}','void f() {\n    for (int i = 0; i < n; i++) {\n        a[i] = 1;\n    }\n}'],
  [java(),'class X{int n=3;}','class X {\n    int n = 3;\n}'],
  [javascript(),'function f(x,y){return x+y;}','function f(x, y) {\n    return x + y;\n}'],
  [python(),'def f(x,y):\n  return x+y # a,b','def f(x, y):\n  return x + y # a,b']
]){
  let state=EditorState.create({doc,extensions:[mode,history()]});
  const dispatch=tr=>{state=tr.state;};
  dispatch(state.update(beautifyEdit(state)));
  assert.equal(state.doc.toString(),expected);
  assert.equal(beautifyEdit(state),null);
  dispatch(state.update(resetEdit(state,'starter')));
  assert.equal(state.doc.toString(),'starter');
  assert(undo({state,dispatch}));
  assert.equal(state.doc.toString(),expected);
  assert(undo({state,dispatch}));
  assert.equal(state.doc.toString(),doc);
}
console.log('PASS: offline formatting, stable repeat, reset and separate undo steps');
