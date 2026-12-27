// Native tab-scoped panel; never enable a window-wide default panel.
// Never forward arbitrary exceptions (which might contain API credentials)
// to the console. User-facing Judge0 errors are handled separately.
function report() { console.warn('Panel Lab: background operation failed.'); }
function configureTab(tabId) {
  if (!Number.isInteger(tabId) || tabId < 0) return Promise.resolve();
  return chrome.sidePanel.setOptions({
    tabId, path: 'panel.html?tabId=' + tabId, enabled: true
  });
}
async function setup() {
  await chrome.sidePanel.setOptions({enabled: false});
  await chrome.sidePanel.setPanelBehavior({openPanelOnActionClick: true});
  const tabs = await chrome.tabs.query({});
  await Promise.allSettled(tabs.map(tab => configureTab(tab.id)));
}
chrome.runtime.onInstalled.addListener(() => setup().catch(report));
chrome.runtime.onStartup.addListener(() => setup().catch(report));
chrome.tabs.onCreated.addListener(tab => configureTab(tab.id).catch(report));
// Chrome restores each tab-specific panel on activation. Closing or
// reconfiguring it on a tab switch would discard that tab's open state.

importScripts('judge0.js','model.js');
const ALARM='judge0-language-refresh';
let refreshInProgress;
async function refreshLanguages(force=false) {
  const {judge0Config:config,judge0Languages:cache}=await chrome.storage.local.get(['judge0Config','judge0Languages']);
  if(!config?.base) return {languages:[],error:'Set your Judge0 API in Settings.'};
  const context={backend:config.backend||'judge0',configId:config.id};
  const validCache=config.backend!=='local'||cache?.languages?.every(l=>Array.isArray(l.supportedFlags));
  const cached=validCache&&cache?.configId===config.id ? cache.languages : [];
  if(validCache && !force && Judge0.isFresh(cache,config)) return {...context,languages:cached,fetchedAt:cache.fetchedAt};
  if(refreshInProgress?.id===config.id) return refreshInProgress.promise;
  const promise=(async()=>{
    try {
      if(!await chrome.permissions.contains({origins:[Judge0.permissionFor(config.base)]})) throw Error('Judge0 host permission is missing. Save API settings again.');
      const languages=await Judge0.getLanguages(config);
      if(config.backend==='local'&&(languages.length!==1||languages[0].id!==1001||!languages[0].name.startsWith('C++ (GCC ')))throw Error('Unexpected local compiler list.');
      const current=(await chrome.storage.local.get('judge0Config')).judge0Config;
      if(current?.id!==config.id) return {languages:[],error:'API configuration changed; refresh again.'};
      const fetchedAt=Date.now();
      await chrome.storage.local.set({judge0Languages:{configId:config.id,languages,fetchedAt}});
      return {...context,languages,fetchedAt};
    } catch(error) {
      return {...context,languages:cached||[],error:error.message||'Judge0 request failed.',stale:Boolean(cached?.length)};
    }
  })();
  refreshInProgress={id:config.id,promise};
  try{return await promise;}finally{if(refreshInProgress?.promise===promise)refreshInProgress=null;}
}
async function scheduleLanguages(){
  if(!await chrome.alarms.get(ALARM)) await chrome.alarms.create(ALARM,{periodInMinutes:1440});
  await refreshLanguages();
}
chrome.runtime.onInstalled.addListener(()=>scheduleLanguages().catch(report));
chrome.runtime.onStartup.addListener(()=>scheduleLanguages().catch(report));
chrome.alarms.onAlarm.addListener(alarm=>{if(alarm.name===ALARM)refreshLanguages(true).catch(report);});
async function validatedConfig(message){
  const {judge0Config:config,judge0Languages:cache}=await chrome.storage.local.get(['judge0Config','judge0Languages']);
  if(!config?.base)throw Error('Set your Judge0 API in Settings.');
  if(message.configId!==config.id)throw Error('Backend changed. Refresh languages before running.');
  if(config.backend==='local'&&message.language_id!==1001)throw Error('Local runner supports C++ only.');
  if(!await chrome.permissions.contains({origins:[Judge0.permissionFor(config.base)]}))throw Error('Judge0 host permission is missing. Save API settings again.');
  const compiler=cache?.configId===config.id&&cache.languages?.find(x=>x.id===message.language_id&&x.name===message.compilerName&&!x.is_archived);
  if(!compiler)throw Error('Compiler list changed. Refresh languages and select a compiler again.');
  if(typeof message.source_code!=='string'||!message.source_code.trim()||typeof message.stdin!=='string')throw Error('Enter source code before running.');
  const options=PanelModel.cppStandards(compiler.name,compiler.supportedFlags);
  if((options.length&&!options.some(x=>x.flag===message.compiler_options))||(!options.length&&message.compiler_options))throw Error('Invalid C++ compiler options. Select a supported standard.');
  return config;
}
const executionError=(error,fallback)=>({error:error.message||fallback,...(error.gateway?{gateway:error.gateway}:{})});
// The UI owns the overall deadline, including service-worker messaging.
// Each network request is also bounded by the remaining budget.
function requestTimeout(message){
  if(message.deadline===undefined)return 10000;
  const remaining=message.deadline-Date.now();
  if(!Number.isFinite(remaining)||remaining<=0)throw Error('Judge0 timed out waiting for a result. The submission may still be running.');
  return Math.min(10000,Math.ceil(remaining));
}
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
  if(sender.id!==chrome.runtime.id)return;
  if(message?.type==='judge0:languages'){
    refreshLanguages(message.force===true).then(reply,error=>reply({languages:[],error:error.message}));
    return true;
  }
  if(message?.type==='judge0:run'){
    validatedConfig(message).then(config=>Judge0.runCode(config,message)).then(result=>reply({result}),error=>reply(executionError(error,'Judge0 execution failed.')));
    return true;
  }
  if(message?.type==='judge0:submit'){
    validatedConfig(message).then(async config=>({token:await Judge0.submitCode(config,message,{timeout:requestTimeout(message)}),configId:config.id})).then(reply,error=>reply(executionError(error,'Judge0 submission failed.')));
    return true;
  }
  if(message?.type==='judge0:poll'){
    (async()=>{
      const {judge0Config:config}=await chrome.storage.local.get('judge0Config');
      if(!config?.base||config.id!==message.configId)throw Error('API settings changed during execution.');
      if(typeof message.token!=='string'||!message.token)throw Error('Invalid submission token.');
      if(!await chrome.permissions.contains({origins:[Judge0.permissionFor(config.base)]}))throw Error('Judge0 host permission is missing.');
      return {result:await Judge0.getSubmission(config,message.token,{timeout:requestTimeout(message)})};
    })().then(reply,error=>reply(executionError(error,'Judge0 result request failed.')));
    return true;
  }
});
