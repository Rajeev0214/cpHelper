const $=id=>document.getElementById(id);
const api=globalThis.chrome;
const {families,problemScope,groupLanguages,cppStandards,preferredCppStandard,draftKey,solutionFilename}=PanelModel;
const rawTabId=new URLSearchParams(location.search).get('tabId');
const tabId=rawTabId===null?null:Number(rawTabId);
let site=null,scope=null,language='cpp',dark=localStorage.getItem('panel-theme')==='dark';
let groups=groupLanguages([]),request=0,enabled=false,closing=false,latestUrl='',running=false,runRevision=0;
let pendingRetry=null,retryTimer=null;
let localMode=false,configId;
const RUN_TIMEOUT_MS=30000,POLL_INTERVAL_MS=750;
const timeoutMessage='Judge0 timed out waiting for a result. The submission may still be running.';
const status=$('status');
const cases=createCasePanel();
function addOption(select,value,label) {
  const option=document.createElement('option');
  option.value=String(value);option.textContent=label;
  select.appendChild(option);
}
for(const [key,family] of Object.entries(families))addOption($('language'),key,family.label);
function count(){ $('count').textContent=editor.getCode().length+' characters'; }
function changed(code) {
  count();
  if(!enabled||!scope)return;
  invalidateRun();
  try{localStorage.setItem(draftKey(scope,language),code);status.textContent='Saved locally';}
  catch{status.textContent='Not saved — storage unavailable';}
}
function fallbackEditor(parent,onChange) {
  const field=document.createElement('textarea');field.setAttribute('aria-label','Source code');field.spellcheck=false;
  parent.appendChild(field);
  field.oninput=()=>onChange(field.value);
  return {load:(code,lang,dark,enabled)=>{field.value=code;field.disabled=!enabled;},selection:()=>field.value.slice(field.selectionStart,field.selectionEnd),
    insert(code){
      const pos=field.selectionDirection==='backward'?field.selectionStart:field.selectionEnd;
      field.focus();field.setSelectionRange(pos,pos);
      document.execCommand('insertText',false,code);
    },getCode:()=>field.value,setEnabled:value=>{field.disabled=!value;},setTheme:()=>{},focus:()=>field.focus()};
}
const editor=globalThis.PanelCodeMirror?.createEditor($('editor'),changed) || fallbackEditor($('editor'),changed);
$('build-warning').hidden=Boolean(globalThis.PanelCodeMirror);
const zoomKey='panel-zoom:v1', defaultSize=100, minSize=70, maxSize=200;
let zoomPercent=defaultSize;
function setPanelZoom(value,save=false){
  zoomPercent=Number.isInteger(value)?Math.max(minSize,Math.min(maxSize,value)):defaultSize;
  $('workspace').style.setProperty('--panel-zoom',String(zoomPercent/100));
  editor.requestMeasure?.();
  $('zoom-reset').textContent=zoomPercent+'%';
  $('zoom-down').disabled=zoomPercent===minSize;
  $('zoom-up').disabled=zoomPercent===maxSize;
  if(save){
    try{localStorage.setItem(zoomKey,String(zoomPercent));}catch{/* Keep this session's size. */}
  }
}
setPanelZoom(Number(localStorage.getItem(zoomKey)||defaultSize));
$('zoom-down').onclick=()=>setPanelZoom(zoomPercent-10,true);
$('zoom-up').onclick=()=>setPanelZoom(zoomPercent+10,true);
$('zoom-reset').onclick=()=>setPanelZoom(defaultSize,true);
document.addEventListener('keydown',event=>{
  if(!(event.ctrlKey||event.metaKey)||event.altKey||event.isComposing)return;
  let size;
  switch(event.key){
    case '+': case '=': size=zoomPercent+10;break;
    case '-': case '_': size=zoomPercent-10;break;
    case '0': size=defaultSize;break;
    default: return;
  }
  event.preventDefault();
  event.stopPropagation();
  setPanelZoom(size,true);
},true);
function theme(){
  document.documentElement.classList.toggle('dark',dark);
  $('theme').title=dark?'Switch to light theme':'Switch to dark theme';
  $('theme').setAttribute('aria-label',dark?'Switch to light theme':'Switch to dark theme');
  editor.setTheme(dark);
}
$('theme').onclick=()=>{dark=!dark;localStorage.setItem('panel-theme',dark?'dark':'light');theme();};
$('settings').onclick=()=>api.runtime.openOptionsPage();
function setEnabled(value){
  enabled=value;
  editor.setEnabled(value);
  $('language').disabled=!value||localMode;
  $('version').disabled=!value||!(groups[language]?.length);
  renderStandards();
  $('download').disabled=!value;
  $('beautify').disabled=!value||!editor.beautify;
  $('reset-editor').disabled=!value||!editor.reset;
  $('stdin').disabled=!value;
  updateRunButton();
}
function currentCompiler(){return (groups[language]||[]).find(x=>String(x.id)===$('version').value);}
function standardKey(compiler){return 'cpp-standard:v1:'+compiler.name;}
function renderStandards(){
  const select=$('standard'), compiler=currentCompiler();
  $('standard-control').hidden=language!=='cpp';
  $('standard-hint').hidden=language!=='cpp';
  select.replaceChildren();
  const options=language==='cpp'&&compiler?cppStandards(compiler.name,compiler.supportedFlags):[];
  const selected=options.length?preferredCppStandard(options,localStorage.getItem(standardKey(compiler))):null;
  if(!selected)addOption(select,'','Compiler default');
  else{
    for(const option of options)addOption(select,option.standard,option.label);
    select.value=selected.standard;
  }
  select.disabled=!enabled||!selected;
  $('standard-hint').textContent=selected?selected.flag:'No known standard options for this compiler.';
  select.title='C++ standard: '+$('standard-hint').textContent;
  updateRunButton();
}
function renderVersions(){
  const versions=groups[language]||[];
  const select=$('version');
  select.replaceChildren();
  if(!versions.length){addOption(select,'','No API version available');}
  else {
    for(const v of versions)addOption(select,v.id,v.name);
    const preferred=localStorage.getItem('compiler:v1:'+language);
    if(versions.some(v=>String(v.id)===preferred))select.value=preferred;
  }
  select.disabled=!enabled||!versions.length;
  renderStandards();
}
$('version').onchange=()=>{invalidateRun();localStorage.setItem('compiler:v1:'+language,$('version').value);renderStandards();};
$('standard').onchange=()=>{
  const compiler=currentCompiler();
  if(!enabled||language!=='cpp'||!compiler)return;
  const option=cppStandards(compiler.name,compiler.supportedFlags).find(x=>x.standard===$('standard').value);
  if(!option)return;
  invalidateRun();
  localStorage.setItem(standardKey(compiler),option.standard);
  renderStandards();
};
const templates=globalThis.createTemplates?.(api,editor,families,()=>({language,enabled,scope}));
let waitingForTemplates=Boolean(templates);
templates?.ready.then(()=>{
  waitingForTemplates=false;
  if(scope&&!closing)loadDraft();
});
function loadDraft(){
  if(waitingForTemplates)return;
  if(!scope){status.textContent='';editor.load('',language,dark,false);setEnabled(false);count();return;}
  let code;
  try{
    const key=draftKey(scope,language);
    const saved=localStorage.getItem(key);
    const starter=saved===null && templates?.defaultFor(language);
    code=saved ?? (starter ? starter.code : families[language].boilerplate);
    status.textContent=saved===null?'New draft':'Saved locally';
    if(starter)localStorage.setItem(key,code);
  }
  catch{status.textContent='Storage unavailable — editor disabled';editor.load('',language,dark,false);setEnabled(false);return;}
  editor.load(code,language,dark,true);setEnabled(true);count();renderVersions();
}
function activateScope(url){
  site=websiteScope(url,tabId);
  const next=problemScope(url);
  if(next?.key===scope?.key&&next&&enabled)return;
  scope=next;
  cases.reset();
  invalidateRun();
  if(scope)cases.load(scope.key);
  $('mode').textContent=scope?.label||'No problem selected';
  $('site-label').hidden=Boolean(scope);
  $('site-label').textContent=scope?'':'Open a Codeforces, AtCoder or CSES problem in this tab.';
  if(scope){
    const remembered=localStorage.getItem('language:v1:'+scope.key);
    language=localMode?'cpp':Object.hasOwn(families,remembered)?remembered:language;
  }
  $('language').value=language;
  loadDraft();renderVersions();
}
$('language').onchange=()=>{
  if(!scope||!enabled)return;
  const next=$('language').value;
  if(!Object.hasOwn(families,next))return;
  invalidateRun();
  language=next;localStorage.setItem('language:v1:'+scope.key,language);loadDraft();
};
$('beautify').onclick=()=>{
  if(enabled && scope)editor.beautify?.();
};
$('reset-editor').onclick=()=>{
  if(!enabled || !scope || !editor.reset)return;
  const starter=templates?.defaultFor(language);
  const code=starter?.code ?? families[language].boilerplate;
  if(editor.getCode()===code)return editor.focus();
  const target=starter ? 'template “'+starter.name+'”' : 'built-in starter';
  if(confirm('Reset this '+families[language].label+' draft to the '+target+'? You can undo with Ctrl+Z.'))
    editor.reset(code);
};
$('download').onclick=()=>{
  if(!enabled)return;
  const url=URL.createObjectURL(new Blob([editor.getCode()],{type:'text/plain;charset=utf-8'}));
  const link=document.createElement('a');link.href=url;link.download=solutionFilename(scope,language);link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
};
function updateRunButton(){
  const cooldown=pendingRetry&&Date.now()<pendingRetry.notBefore;
  $('run').disabled=!enabled||running||!currentCompiler()||Boolean(cooldown);
  $('add-case').disabled=!enabled||running;
  $('run').title=cases.samples.length?'Run all nonempty cases':'Run once with empty input';
  $('run').textContent=running?'Running...':'Run';
  $('retry').disabled=!enabled||running||!pendingRetry||Boolean(cooldown);
  $('retry').textContent=cooldown?'Retry (wait '+Math.ceil((pendingRetry.notBefore-Date.now())/1000)+'s)':'Retry';
}
function runStatus(text,error=false){
  $('run-status').setAttribute('data-passed',String(text==='Passed'));
  $('run-status').textContent=text;
  $('run-status').setAttribute('data-error',String(error));
}
$('jump-error').onclick=()=>editor.jumpToError?.();
function clearRunResult(){
  editor.showErrors?.(null);
  $('jump-error').hidden=true;
  pendingRetry=null;
  if(retryTimer!==null){clearTimeout(retryTimer);retryTimer=null;}
  $('gateway-error').hidden=true;
  $('gateway-details').open=false;
  $('gateway-raw').textContent='';
  runStatus('No execution yet.');
  $('run-compiler').hidden=true;
  $('run-output').hidden=true;
  for(const id of ['stdout','stderr','compile-output','run-message','run-time','run-memory'])$(id).textContent='';
}
function invalidateRun(item){
  runRevision++;
  running=false;
  for(const sample of cases.samples)delete sample.waiting;
  cases.clear(item?[item]:undefined);
  clearRunResult();
  updateRunButton();
}
async function workerRequest(message,stage,deadline){
  const remaining=deadline-Date.now();
  if(remaining<=0)throw Error(timeoutMessage);
  let timer;
  let reply;
  try{
    reply=await Promise.race([
      api.runtime.sendMessage({...message,deadline}),
      new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(timeoutMessage)),remaining);})
    ]);
  }finally{clearTimeout(timer);}
  if(Date.now()>=deadline)throw Error(timeoutMessage);
  if(!reply||typeof reply!=='object')throw Error('No background response during '+stage+'. Reload Panel Lab at chrome://extensions, reopen the panel, and try again.');
  if(reply.error){const error=Error(reply.error);if(reply.gateway)error.gateway=reply.gateway;throw error;}
  return reply;
}
function showGateway(error,submission,compilerLabel,created){
  const wait=Math.max(0,Math.ceil((error.notBefore-Date.now())/1000));
  pendingRetry={submission,compilerLabel,created,notBefore:error.notBefore};
  runStatus('Judge server unavailable',true);
  $('gateway-error').hidden=false;
  $('gateway-details').open=false;
  $('gateway-raw').textContent=error.gateway.details||'HTTP '+error.gateway.status;
  $('retry-note').textContent=(wait?'Wait '+wait+'s before retrying. ':'')+(created?'Retry checks the existing submission.':'Retry sends the previous code and input once; the original request may have reached the server.');
  if(wait)retryTimer=setTimeout(()=>{retryTimer=null;updateRunButton();},wait*1000+25);
}
function showCase(item){
  clearRunResult();
  if(item.compilerLabel){
    $('run-compiler').hidden=false;
    $('run-compiler').textContent=item.compilerLabel;
  }
  if(item.error){
    const {error,submission,created}=item.error;
    if(error.gateway)showGateway(error,submission,item.compilerLabel,created);
    else runStatus(error.message||'Judge0 execution failed.',true);
  }else if(item.result){
    const result=item.result;
    const line=editor.showErrors?.(result);
    if(line){
      $('jump-error').textContent='Go to line '+line;
      $('jump-error').hidden=false;
    }
    runStatus(item.verdict==='Failed'?'Failed · Wrong answer':item.verdict||caseVerdict(result,item),
      result.status.id!==3||item.verdict==='Failed');
    $('run-time').textContent=result.time!=null?result.time+' s':'Not reported';
    $('run-memory').textContent=result.memory!=null?result.memory+' KB':'Not reported';
    $('stdout').textContent=result.stdout||'(empty)';
    $('stderr').textContent=result.stderr||'(empty)';
    $('compile-output').textContent=result.compile_output||'(empty)';
    $('run-message').textContent=isSegfault(result)
      ? 'Segmentation fault. Check array bounds, vector sizes and invalid pointers.' +
        (line?'':' No source line was reported.') + (result.message?'\n'+result.message:'')
      : result.message||'(empty)';
    $('run-output').hidden=false;
  }
  updateRunButton();
}

async function runOne(item,revision,retry,batch){
  const compiler=currentCompiler();
  const selected=language==='cpp'?cppStandards(compiler.name,compiler.supportedFlags).find(x=>x.standard===$('standard').value):null;
  const submission=retry?.submission||{type:'judge0:submit',configId,language_id:compiler.id,compilerName:compiler.name,source_code:editor.getCode(),stdin:item.input};
  if(!retry&&selected)submission.compiler_options=selected.flag;
  let created=retry?.created;
  item.compilerLabel=compiler.name+(selected?' / '+selected.flag:'');
  if(cases.active===item)showCase(item);
  const progress=text=>{if(cases.active===item)runStatus(text);};
  const deadline=Date.now()+RUN_TIMEOUT_MS;
  progress(created?'Waiting for Judge0...':'Submitting to Judge0...');
  try{
    if(!created)created=await workerRequest(submission,'submission',deadline);
    if(revision!==runRevision)return;
    if(!created.token||!created.configId)throw Error('Background worker did not return a submission token. Reload the extension.');
    progress('Waiting for Judge0...');
    let result;
    while(Date.now()<deadline){
      const reply=await workerRequest({type:'judge0:poll',token:created.token,configId:created.configId},'result polling',deadline);
      if(revision!==runRevision)return;
      result=reply.result;
      if(!Number.isInteger(result?.status?.id)||result.status.id<1)throw Error('Background worker returned an invalid execution result. Reload the extension.');
      if(result.status.id>2)break;
      progress(result.status.description||'Waiting for Judge0...');
      await new Promise(resolve=>setTimeout(resolve,Math.min(POLL_INTERVAL_MS,Math.max(0,deadline-Date.now()))));
      if(revision!==runRevision)return;
    }
    if(!result||result.status.id<=2)throw Error('Judge0 timed out waiting for a result. The submission may still be running.');
    item.result=result;
    const verdict=caseVerdict(result,item);
    if(verdict!=='Output only')item.verdict=verdict;
  }catch(error){
    if(revision!==runRevision)return;
    // Only this explicit local refusal guarantees that no job was created.
    if(batch && !created && error.gateway?.localBusy){
      batch.waiting.push(item);
      batch.resumeAt=Math.max(batch.resumeAt,Date.now()+1000*(error.gateway.retryAfter||1));
      item.waiting=true;
      progress('Waiting for a free local compiler slot...');
      cases.renderTabs();
      return;
    }
    if(error.gateway){
      const delay=Math.min(86400,Math.max(0,Number(error.gateway.retryAfter)||0));
      error.notBefore=Date.now()+delay*1000;
    }
    item.error={error,submission,created};
    item.verdict='Server error';
  }
  if(cases.active===item)showCase(item);
  cases.renderTabs();
}

async function runCases(retry=null){
  if(!enabled||running||!scope||!currentCompiler()||(pendingRetry&&Date.now()<pendingRetry.notBefore))return;
  const queue=retry?[cases.active]:cases.queue();
  $('results').open=true;
  if(!queue.length){runStatus('All cases are empty. Enter input or expected output.');return;}
  if(!queue.includes(cases.active))cases.select(queue[0]);
  const revision=++runRevision;
  running=true;
  cases.clear(queue);
  updateRunButton();
  try{
    // Match the local compiler limit. Each job retains its own token and deadline.
    const batch=localMode && !retry && cases.samples.length ? {waiting:[],resumeAt:0} : null;
    let next=0;
    async function worker(){
      while(revision===runRevision && !batch?.waiting.length && next<queue.length){
        const item=queue[next++];
        await runOne(item,revision,retry,batch);
      }
    }
    const parallel=localMode?Math.min(4,queue.length):queue.length;
    await Promise.all(Array.from({length:parallel},worker));
    // Older local runners have only one slot. Drain refused and unstarted
    // cases serially after accepted jobs finish. Never repeat accepted jobs.
    if(batch?.waiting.length && revision===runRevision){
      const wait=batch.resumeAt-Date.now();
      if(wait>0)await new Promise(resolve=>setTimeout(resolve,wait));
      for(const item of [...batch.waiting,...queue.slice(next)]){
        if(revision!==runRevision)break;
        delete item.waiting;
        await runOne(item,revision,null,null);
      }
    }
  }finally{
    if(revision===runRevision){
      running=false;
      cases.renderTabs();
      updateRunButton();
    }
  }
}
$('retry').onclick=()=>{if(pendingRetry)return runCases(pendingRetry);};
$('run').onclick=()=>runCases();

window.addEventListener('storage',event=>{
  if(event.key===zoomKey)setPanelZoom(Number(event.newValue||defaultSize));
  if(scope&&enabled&&event.key===draftKey(scope,language)&&event.newValue!==null&&event.newValue!==editor.getCode()){
    invalidateRun();
    editor.load(event.newValue,language,dark,true);count();status.textContent='Updated from another tab';
  }
});
async function loadLanguages(force=false){
  const id=++request;
  $('api-status').textContent='Loading Judge0 languages…';
  $('refresh').disabled=true;
  try{
    const reply=await api.runtime.sendMessage({type:'judge0:languages',force});
    if(id!==request)return;
    const before=currentCompiler();
    groups=groupLanguages(reply.languages);
    if(configId!==reply.configId||localMode!==(reply.backend==='local'))invalidateRun();
    configId=reply.configId;
    const wasLocal=localMode;
    localMode=reply.backend==='local';
    if(wasLocal!==localMode&&scope){
      const remembered=localStorage.getItem('language:v1:'+scope.key);
      language=localMode?'cpp':Object.hasOwn(families,remembered)?remembered:'cpp';
      $('language').value=language;
      loadDraft();
    }
    $('local-warning').hidden=!localMode;
    $('language-control').hidden=localMode;
    renderVersions();
    if(before && before.id!==currentCompiler()?.id)invalidateRun();
    $('api-status').hidden=!reply.error;
    $('api-status').textContent=reply.error?(reply.stale?'Using cached versions. ':'')+reply.error:localMode?'Local C++ runner ready':'Judge0 languages ready';
    $('refresh').title=reply.error?'Refresh compilers':$('api-status').textContent+' - Refresh compilers';
  }catch(error){if(id===request)$('api-status').textContent='Language request failed: '+error.message;}
  finally{if(id===request)$('refresh').disabled=false;}
}
$('refresh').onclick=()=>loadLanguages(true);
theme();setEnabled(false);
if(api?.runtime?.id&&Number.isInteger(tabId)&&tabId>=0){
  api.runtime.onMessage?.addListener((message,sender)=>{
    if(message?.type==='panel:samples-ready'&&sender.id===api.runtime.id&&sender.tab?.id===tabId&&
       sender.frameId===0&&scope&&problemScope(sender.url)?.key===scope.key)cases.load(scope.key);
  });
  let revision=0;
  api.tabs.onUpdated.addListener((changedId,changeInfo)=>{
    if(changedId!==tabId)return;
    if(changeInfo.status==='complete'&&!changeInfo.url&&scope)cases.load(scope.key);
    if(changeInfo.url===undefined)return;
    revision++;latestUrl=changeInfo.url;
    if(closing)return;
    const next=websiteScope(latestUrl,tabId);
    if(!shouldCloseOnNavigation(site,next)){activateScope(latestUrl);return;}
    closing=true;cases.reset();invalidateRun();setEnabled(false);
    $('site-label').hidden=false;
    $('site-label').textContent='Google navigation — closing panel';
    api.sidePanel.close({tabId}).catch(error=>{
      console.warn('Panel Lab: close failed',error);closing=false;
      activateScope(latestUrl);status.textContent='Could not close automatically';
    });
  });
  const initialRevision=revision;
  api.tabs.get(tabId).then(tab=>{if(revision===initialRevision)activateScope(tab.url);}).catch(()=>{if(revision===initialRevision)$('mode').textContent='Tab unavailable';});
  api.storage.onChanged.addListener((changes,area)=>{
    if(area!=='local')return;
    if(changes.judge0Config){groups=groupLanguages([]);configId=null;invalidateRun();renderVersions();}
    if(changes.judge0Config||changes.judge0Languages)loadLanguages();
  });
  loadLanguages();
}else{
  $('mode').textContent='Open the extension in a browser tab';
  $('api-status').textContent='Extension context required';
}


