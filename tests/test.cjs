const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {websiteScope,shouldCloseOnNavigation,isGoogleSearchHost}=require('../chromium/site-key.js');
assert.equal(websiteScope('https://example.com/a',1).key,websiteScope('https://example.com/b',2).key);
assert.notEqual(websiteScope('https://example.com/a',1).key,websiteScope('https://other.example/a',2).key);
assert.notEqual(websiteScope('https://example.com/a',1).key,websiteScope('http://example.com/a',2).key);
assert.notEqual(websiteScope('https://example.com:8080/a',1).key,websiteScope('https://example.com/a',1).key);
assert.equal(websiteScope('chrome://newtab/',3).persistent,false);
assert.notEqual(websiteScope('chrome://newtab/',3).key,websiteScope('chrome://newtab/',4).key);
const site=url=>websiteScope(url,1);
assert.equal(shouldCloseOnNavigation(site('https://www.google.com/search?q=cses'),site('https://cses.fi/problemset/')),true);
assert.equal(shouldCloseOnNavigation(site('https://cses.fi/problemset/'),site('https://www.google.co.in/')),true);
assert.equal(shouldCloseOnNavigation(site('https://cses.fi/'),site('https://codeforces.com/')),false);
assert.equal(shouldCloseOnNavigation(site('https://www.google.com/search?q=one'),site('https://www.google.com/search?q=two')),false);
assert.equal(isGoogleSearchHost('accounts.google.com'),false);
assert.equal(isGoogleSearchHost('google.com.example.org'),false);
assert.equal(isGoogleSearchHost('www.google.co.uk'),true);
assert.equal(isGoogleSearchHost('google.com.au'),true);
console.log('PASS: Google Search boundary only');
const log=[],events={};
const event=name=>({addListener:fn=>{(events[name]??=[]).push(fn);}}); const fire=(name,arg)=>events[name]?.forEach(fn=>fn(arg));
const chrome={
  runtime:{onInstalled:event('installed'),onStartup:event('startup'),onMessage:event('message')},
  tabs:{query:async()=>[{id:1},{id:2}],onCreated:event('created'),onActivated:event('activated')},
  storage:{local:{get:async()=>({})}},
  alarms:{get:async()=>null,create:async(name,o)=>log.push(["alarm",o]),onAlarm:event("alarm")},
  sidePanel:{
    setOptions:async o=>log.push(['options',o]),
    setPanelBehavior:async o=>log.push(['behavior',o]),
    close:async o=>log.push(['close',o])
  }
};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../chromium/background.js'),'utf8'),{chrome,console,importScripts(){},Judge0:{}});
(async()=>{
  fire("installed");
  await new Promise(resolve=>setImmediate(resolve));
  assert(log.some(([kind,o])=>kind==='options'&&o.enabled===false&&o.tabId===undefined));
  assert(log.some(([kind,o])=>kind==='options'&&o.tabId===1&&o.path==='panel.html?tabId=1'));
  assert(log.some(([kind,o])=>kind==='options'&&o.tabId===2&&o.path==='panel.html?tabId=2'));
  fire("created",{id:3});
  const beforeSwitch=log.length;
  for(const tabId of [1,3,1,2,3,1])fire("activated",{tabId});
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(log.slice(beforeSwitch),[],'Switching tabs must leave native panel state untouched');
  assert(log.some(([kind,o])=>kind==='behavior'&&o.openPanelOnActionClick));
  assert(!log.some(([kind])=>kind==='close'));
  assert(log.some(([kind,o])=>kind==='options'&&o.tabId===3&&o.path==='panel.html?tabId=3'));
  assert(!log.some(([kind,o])=>kind==='options'&&o.enabled===true&&o.tabId===undefined));
  assert(log.some(([kind,o])=>kind==='alarm'&&o.periodInMinutes===1440));
  console.log('PASS: site isolation, temporary tabs, tab-specific registration and preserving panel state on tab switches');
})().catch(error=>{console.error(error);process.exitCode=1;});

