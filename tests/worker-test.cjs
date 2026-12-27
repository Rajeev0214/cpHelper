const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const Judge0=require('../chromium/judge0.js');
const PanelModel=require('../chromium/model.js');
const events={},store={},logs=[];
const event=name=>({addListener:fn=>(events[name]??=[]).push(fn)});
let calls=0,fail=false,permission=true;
const config={id:'first',base:'https://example.org',token:'test'};
store.judge0Config=config;
const chrome={
 runtime:{id:'test',onInstalled:event('installed'),onStartup:event('startup'),onMessage:event('message')},
 tabs:{onCreated:event('created'),onActivated:event('activated')},
 sidePanel:{},
 permissions:{contains:async()=>permission},
 storage:{local:{
   get:async keys=>Object.fromEntries((Array.isArray(keys)?keys:[keys]).map(k=>[k,store[k]])),
   set:async values=>Object.assign(store,values)
 }},
 alarms:{get:async()=>null,create:async()=>{},onAlarm:event('alarm')}
};
let sent,pollTimeout;
const fakeJudge={...Judge0,submitCode:async(cfg,message,options)=>{sent={cfg,message,options};return 'test-token';},getSubmission:async(cfg,token,options)=>{assert.equal(token,'test-token');pollTimeout=options.timeout;return {status:{id:3},stdout:'hello'};},runCode:async(cfg,message)=>{sent={cfg,message};return {status:{id:3}};},getLanguages:async cfg=>{
 calls++;if(fail)throw Error('Network unavailable');
 return [{id:54,name:'C++ (GCC 9)'}];
}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../chromium/background.js'),'utf8'),{
 chrome,console:{warn:e=>logs.push(e)},importScripts(){},Judge0:fakeJudge,PanelModel
});
const request=force=>new Promise(resolve=>{
 const result=events.message[0]({type:'judge0:languages',force},{id:'test'},resolve);
 assert.equal(result,true);
});
const run=message=>new Promise(resolve=>{
  assert.equal(events.message[0]({type:'judge0:run',configId:store.judge0Config.id,language_id:54,compilerName:'C++ (GCC 9)',source_code:'int main(){}',stdin:'',compiler_options:'-std=gnu++17',...message},{id:'test'},resolve),true);
});
(async()=>{
 const result=await request(false);
 assert.equal(result.languages.length,1);assert.equal(calls,1);
 assert.equal(store.judge0Languages.configId,config.id);
 await request(false);assert.equal(calls,1);
 assert.match((await run({configId:'stale'})).error,/Backend changed/);
 const executed=await run({});assert.equal(executed.result.status.id,3);assert.equal(sent.message.compiler_options,'-std=gnu++17');
 const submitted=await run({type:'judge0:submit'});assert.equal(submitted.token,'test-token');assert.equal(submitted.configId,config.id);
 const polled=await run({type:'judge0:poll',token:submitted.token,configId:submitted.configId});assert.equal(polled.result.stdout,'hello');
 const shortDeadline=Date.now()+5000;
 await run({type:'judge0:submit',deadline:shortDeadline});
 assert(sent.options.timeout>0&&sent.options.timeout<=5000);
 await run({type:'judge0:poll',token:submitted.token,configId:submitted.configId,deadline:shortDeadline});
 assert(pollTimeout>0&&pollTimeout<=5000);
 assert.match((await run({type:'judge0:submit',deadline:Date.now()-1})).error,/timed out/);
 assert.match((await run({type:'judge0:poll',token:submitted.token,configId:submitted.configId,deadline:Date.now()-1})).error,/timed out/);
 assert.match((await run({type:'judge0:poll',token:submitted.token,configId:'other'})).error,/settings changed/);
 const invalid=await run({compiler_options:'-std=gnu++26'});assert.match(invalid.error,/Invalid C\+\+ compiler options/);
 const unselected=await run({compiler_options:undefined});assert.match(unselected.error,/Invalid C\+\+ compiler options/);
 const missing=await run({language_id:999});assert.match(missing.error,/Compiler list changed/);
 events.alarm[0]({name:'judge0-language-refresh'});
 await new Promise(resolve=>setImmediate(resolve));assert.equal(calls,2);
 fail=true;
 const stale=await request(true);assert.equal(stale.stale,true);assert.equal(stale.languages.length,1);assert.match(stale.error,/Network/);
 store.judge0Config={...config,id:'second'};
 const changed=await request(false);assert.equal(changed.languages.length,0);assert.match(changed.error,/Network/);
 permission=false;
 const denied=await request(true);assert.match(denied.error,/permission/);
 assert.match((await run({})).error,/permission/);
 console.log('PASS: service worker caches GET /languages, refreshes daily, retains same-config stale cache, rejects other config and missing permission');
})().catch(error=>{console.error(error);process.exitCode=1;});
