(function(root){
  'use strict';
  function visible(el){
    for(let n=el;n&&n.nodeType===1;n=n.parentElement){
      if(n.hidden||n.getAttribute('aria-hidden')==='true'||n.style.display==='none')return false;
      const css=n.ownerDocument.defaultView?.getComputedStyle(n);
      if(css&&(css.display==='none'||css.visibility==='hidden'))return false;
    }
    return true;
  }
  function read(pre){
    const parts=[];
    function walk(n){
      if(n.nodeType===3){parts.push(n.data);return;}
      if(n.nodeType!==1||n.matches('button,script,style,.copy,.btn-copy,.input-output-copier,[hidden],[aria-hidden=true]'))return;
      if(n.tagName==='BR'){parts.push('\n');return;}
      const rows=[...n.children].filter(e=>e.matches('div,.test-example-line'));
      if(rows.length&&[...n.childNodes].every(c=>rows.includes(c)||!c.textContent.trim())){
        rows.forEach((row,i)=>{if(i)parts.push('\n');walk(row);});
      }else n.childNodes.forEach(walk);
    }
    walk(pre);
    return parts.join('').replace(/\r\n?/g,'\n');
  }
  function codeforces(doc){
    const result=[];
    for(const block of doc.querySelectorAll('.sample-test')){
      let input;
      for(const pre of block.querySelectorAll('.input pre,.output pre')){
        if(pre.closest('.input'))input=read(pre);
        else if(input!==undefined){result.push({input,output:read(pre)});input=undefined;}
      }
    }
    return result;
  }
  function pairs(scope,identify){
    const result=[],pending=new Map();
    let heading=null;
    for(const el of scope.querySelectorAll('h1,h2,h3,h4,h5,h6,strong,b,p,pre')){
      if(el.closest('pre')&&el.tagName!=='PRE')continue;
      if(el.tagName!=='PRE'){
        if(el.matches('p')&&!identify(el.textContent.trim()))continue;
        if(el.matches('strong,b')&&el.closest('h1,h2,h3,h4,h5,h6'))continue;
        const copy=el.cloneNode(true);
        copy.querySelectorAll('button,.btn,.copy').forEach(b=>b.remove());
        heading=identify(copy.textContent.trim().replace(/\s+/g,' '));
      }else if(heading){
        const {key,input}=heading;heading=null;
        if(input)pending.set(key,read(el));
        else if(pending.has(key)){
          result.push({input:pending.get(key),output:read(el)});
          pending.delete(key);
        }
      }
    }
    return result;
  }
  function atcoder(doc){
    const task=doc.querySelector('#task-statement');
    if(!task)return [];
    const copies=[...task.querySelectorAll('.lang-en,.lang-ja')];
    const scopes=copies.length?copies.sort((a,b)=>Number(visible(b))-Number(visible(a))||Number(b.matches('.lang-en'))-Number(a.matches('.lang-en'))):[task];
    for(const scope of scopes){
      const result=pairs(scope,text=>{
        const m=text.normalize('NFKC').match(/^(Sample Input|Sample Output|入力例|出力例)\s*(\d*)\s*:?$/i);
        return m&&{input:/input|入力/i.test(m[1]),key:m[2]};
      });
      if(result.length)return result;
    }
    return [];
  }
  function cses(doc){
    const scope=doc.querySelector('.content')||doc.body;
    // Some CSES layouts use bare text nodes for the example labels.
    const clone=scope.cloneNode(true);
    for(const pre of clone.querySelectorAll('pre')){
      const node=pre.previousSibling;
      if(node?.nodeType===3&&/^(input|output)\s*:?$/i.test(node.data.trim())){
        const label=pre.ownerDocument.createElement('strong');
        label.textContent=node.data.trim();node.replaceWith(label);
      }
    }
    return pairs(clone,text=>{
      const m=text.match(/^(?:(?:Sample|Example) )?(Input|Output)\s*(\d*)\s*:?$/i);
      return m&&{input:m[1].toLowerCase()==='input',key:m[2]};
    });
  }
  function parse(doc,url){
    try{
      const host=new URL(url).hostname.replace(/^www\./,'');
      return ({'codeforces.com':codeforces,'atcoder.jp':atcoder,'cses.fi':cses})[host]?.(doc)||[];
    }catch{return [];}
  }
  root.PanelSamples={codeforces,atcoder,cses,parse};
})(globalThis);
