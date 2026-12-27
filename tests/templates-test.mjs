import assert from 'node:assert/strict';
import {EditorState} from '@codemirror/state';
import {history,undo,redo} from '@codemirror/commands';
import {insertion} from '../src/insertion.mjs';
import library from '../chromium/templates.js';
import model from '../chromium/model.js';

const entry={id:'a',language:'cpp',name:'Main',tags:['math'],code:'int main(){}',isDefault:true};
const parse=templates=>library.validate({version:1,templates},model.families).templates;
const items=parse([entry]);
assert.throws(()=>parse([entry,entry]));
assert.throws(()=>parse([{...entry,language:'__proto__'}]));
assert.throws(()=>parse([{...entry,tags:'invalid'}]));
assert.throws(()=>parse([{...entry,code:' '}]));
library.merge(items,parse([entry]));
assert.deepEqual(items,[entry]);
library.merge(items,parse([{...entry,code:'new code'}, {...entry,id:'b',language:'java'}]));
assert.equal(items[1].name,'Main (2)');
assert.equal(items[1].isDefault,false);
assert.equal(items[2].isDefault,true);
assert.deepEqual(items[0],entry);
assert.equal(new Set(items.map(t=>t.id)).size,3);

for(const head of [1,3]){
  let state=EditorState.create({doc:'abcd',extensions:[history()]});
  const dispatch=tr=>{state=tr.state;};
  dispatch(state.update({changes:{from:4,insert:'!'},userEvent:'input.type'}));
  dispatch(state.update({selection:{anchor:4-head,head}}));
  dispatch(state.update(insertion(state,'X\r\nY')));
  const expected='abcd!'.slice(0,head)+'X\nY'+'abcd!'.slice(head);
  assert.equal(state.doc.toString(),expected);
  assert.equal(state.selection.main.head,head+3);
  assert(undo({state,dispatch}));
  assert.equal(state.doc.toString(),'abcd!');
  assert(redo({state,dispatch}));
  assert.equal(state.doc.toString(),expected);
}
console.log('PASS: backup validation, conflicts, defaults, selection preservation and isolated undo/redo');

// Exercise the real dialog callbacks with two panels sharing one storage area.
const nodes=new Map();
function node(){
  return {children:[],options:[{},{}],value:'',hidden:false,focus(){},add(){},
    append(...children){this.children.push(...children);},
    replaceChildren(){this.children=[];},get childElementCount(){return this.children.length;},
    showModal(){this.open=true;},close(){this.open=false;}};
}
function get(id){
  if(!nodes.has(id))nodes.set(id,node());
  return nodes.get(id);
}
globalThis.document={getElementById:get,createElement:node};
globalThis.Option=class {};
Object.defineProperty(navigator,'locks',{value:{request:(_,cb)=>cb()}});
const db={},listeners=[];
const api={storage:{local:{get:async()=>structuredClone(db),set:async next=>{
  Object.assign(db,structuredClone(next));
  listeners.forEach(fn=>fn({panelTemplates:{newValue:next.panelTemplates}},'local'));
}},onChanged:{addListener:fn=>listeners.push(fn)}}};
const scope={},editor={getCode:()=> 'whole file',selection:()=> 'file',insert(code){this.inserted=code;},focus(){}};
const init=()=>library.createTemplates(api,editor,model.families,()=>({scope,language:'cpp',enabled:true}));
const first=init(),second=init();
await Promise.all([first.ready,second.ready]);
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const click=id=>get(id).onclick();
const action=async label=>{
  get('tpl-list').children[0].children[2].children.find(b=>b.textContent===label).onclick();
  await flush();
};
const save=async()=>{get('tpl-form').onsubmit({preventDefault(){}});await flush();};
click('templates');click('tpl-copy');
assert.equal(get('tpl-code').value,'file');
get('tpl-source').value='file';
get('tpl-source').onchange();
assert.equal(get('tpl-code').value,'whole file');
get('tpl-name').value='Starter';
get('tpl-tags').value='graph, dfs';
await save();
assert.deepEqual(Object.keys(db),['panelTemplates']);
await action('Set default');
assert.equal(first.defaultFor('cpp').code,'whole file');
assert.equal(first.defaultFor('java'),undefined);
await action('Edit');
get('tpl-name').value='Renamed';
await save();
assert.equal(second.defaultFor('cpp').name,'Renamed');
get('tpl-search').value='DFS';
get('tpl-search').oninput();
await action('Insert');
assert.equal(editor.inserted,'whole file');
click('templates');
globalThis.confirm=()=>false;
await action('Delete');
assert(first.defaultFor('cpp'));
globalThis.confirm=()=>true;
await action('Delete');
assert.equal(first.defaultFor('cpp'),undefined);
console.log('PASS: dialog save sources, cross-panel defaults, rename, tag search, insert and delete confirmation');
