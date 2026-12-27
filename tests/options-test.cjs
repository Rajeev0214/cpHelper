const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const crypto=require('node:crypto');
const J=require('../chromium/judge0.js');
const key=crypto.randomUUID(); // Synthetic, never a real API credential.
const base='https://judge.example/api';
const cases=[
  ['none',{Accept:'application/json'}],
  ['x-auth-token',{Accept:'application/json','X-Auth-Token':key}],
  ['bearer',{Accept:'application/json',Authorization:'Bearer '+key}],
  ['rapidapi',{Accept:'application/json','X-RapidAPI-Key':key,'X-RapidAPI-Host':'judge.example'}]
];
async function clientTests(){
  for(const [authType,headers] of cases){
    const config={base,authType,token:key};
    assert.deepEqual(J.authHeaders(config,base),headers);
    for(const status of [200,401,403,404,429,502,503,504]){
      const result=await J.testConnection(config,async(url,options)=>{
        assert.equal(url,base+'/about');
        assert.equal(options.method,'GET');
        assert.deepEqual(options.headers,headers);
        assert.equal(options.redirect,'error');
        assert.equal(options.credentials,'omit');
        assert.equal(options.cache,'no-store');
        assert(!url.includes(key));
        return {ok:status===200,status,json(){throw Error('Test must not read the body');},text(){throw Error('Test must not read the body');}};
      });
      assert.deepEqual(result,{ok:status===200,status});
    }
    await J.getLanguages(config,async(url,options)=>{
      assert.equal(url,base+'/languages');assert.deepEqual(options.headers,headers);
      return {ok:true,json:async()=>[{id:1,name:'Python (3)'}]};
    });
    const token=await J.submitCode(config,{source_code:'print(1)',language_id:1,stdin:''},{fetcher:async(url,options)=>{
      assert.deepEqual(options.headers,{...headers,'Content-Type':'application/json'});
      assert(!options.body.includes(key));
      return {ok:true,json:async()=>({token:'submission'})};
    }});
    await J.getSubmission(config,token,{fetcher:async(url,options)=>{
      assert.deepEqual(options.headers,headers);assert(url.includes('/submissions/submission?'));
      return {ok:true,json:async()=>({status:{id:3},stdout:'MQo='})};
    }});
  }
  assert.deepEqual(J.authSettings({token:'',header:'X-Auth-Token'}),{authType:'none',token:''});
  assert.deepEqual(J.authSettings({token:key,header:'X-Auth-Token'}),{authType:'x-auth-token',token:key});
  assert.deepEqual(J.authSettings({token:'Bearer '+key,header:'Authorization'}),{authType:'bearer',token:key});
  assert.deepEqual(J.authSettings({token:key,header:'X-RapidAPI-Key'}),{authType:'rapidapi',token:key});
  assert.deepEqual(J.authHeaders({authType:'bearer',token:'Bearer '+key},base),cases[2][1]);
  for(const authType of ['x-auth-token','bearer','rapidapi']){
    assert.throws(()=>J.authHeaders({authType,token:''},base),/Enter the API key/);
    assert.throws(()=>J.authHeaders({authType,token:key+'\r\nInjected: yes'},base),/valid API key/);
  }
  assert.throws(()=>J.authHeaders({authType:'unknown',token:key},base),/supported authentication/);
  assert.throws(()=>J.normalizeBase('https://*.example.org'),/specific Judge0 hostname/);
  await assert.rejects(J.testConnection({base,authType:'bearer',token:key},async()=>{throw Error(key);}),e=>!e.message.includes(key)&&/Could not reach/.test(e.message));
  await assert.rejects(J.submitCode({base,authType:'rapidapi',token:key},{source_code:'print(1)',language_id:1,stdin:''},{fetcher:async()=>({ok:false,status:502,text:async()=>JSON.stringify({key})})}),e=>!e.gateway.details.includes(key)&&e.gateway.details.includes('[redacted]'));
}
async function uiTests(){
  const elements=new Map(),requests=[],removals=[],tests=[],writes=[],messages=[];
  const old={id:'old',base:'https://old.example',header:'Authorization',token:'Bearer '+key};
  let stored=old,allowed=true,status=401;
  const el=id=>{
    if(!elements.has(id))elements.set(id,{value:id==='auth-type'?'none':'',setAttribute(){},reportValidity:()=>true});
    return elements.get(id);
  };
  const chrome={
    storage:{local:{get:async()=>({judge0Config:stored}),set:async({judge0Config})=>{writes.push(judge0Config);stored=judge0Config;}}},
    permissions:{request:async({origins})=>{requests.push(origins[0]);return allowed;},remove:async({origins})=>{removals.push(origins[0]);return true;}},
    runtime:{sendMessage:async msg=>{messages.push(msg);return {languages:[{}]};}}
  };
  chrome.runtime.id='a'.repeat(32);global.chrome=chrome;
  const Judge0={...J,testConnection:async config=>{tests.push(config);return {ok:status===200,status};}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../chromium/options.js'),'utf8'),{document:{getElementById:el},chrome,Judge0,crypto,URL});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(el('backend').value,'judge0');
  assert.equal(el('auth-type').value,'bearer');
  el('backend').value='local';el('backend').onchange();
  assert.equal(el('base').value,J.LOCAL_URL);
  assert.equal(el('base').readOnly,true);
  assert.equal(el('local-info').hidden,false);
  assert.equal(el('token').value,'');
  assert.equal(el('auth-type').disabled,true);
  el('token').value=crypto.randomBytes(32).toString('hex');
  el('backend').value='judge0';el('backend').onchange();
  assert.equal(el('base').value,old.base);
  assert.equal(el('local-info').hidden,true);
  assert.equal(el('token').value,key);
  el('base').value=base;el('auth-type').value='rapidapi';el('auth-type').onchange();
  assert.equal(el('rapid-host').value,'judge.example');
  const testing=el('test-connection').onclick();
  assert.equal(requests.length,1,'permission requested synchronously in the gesture');
  assert.equal(el('save').disabled,true);
  await testing;
  assert.equal(tests.length,1);assert.equal(tests[0].authType,'rapidapi');
  assert.equal(tests[0].token,key);assert.equal(writes.length,0);
  assert.match(el('result').textContent,/HTTP 401/);
  assert(!el('result').textContent.includes(key));
  assert.deepEqual(requests,['https://judge.example/*']);
  assert.deepEqual(removals,['https://judge.example/*']);
  assert.equal(stored,old);
  status=200;
  await el('test-connection').onclick();
  assert.match(el('result').textContent,/HTTP 200/);
  assert.equal(writes.length,0);
  allowed=false;
  await el('test-connection').onclick();
  assert.match(el('result').textContent,/Permission denied|permission denied/);
  assert.equal(tests.length,2);
  await el('form').onsubmit({preventDefault(){}});
  assert.equal(writes.length,0);
  allowed=true;
  await el('form').onsubmit({preventDefault(){}});
  assert.equal(writes.length,1);
  assert.equal(stored.authType,'rapidapi');
  assert.equal(stored.token,key);
  assert.equal(stored.base,base);
  assert.notEqual(stored.id,old.id);
  assert.equal(removals.at(-1),'https://old.example/*');
  assert.equal(messages[0].type,'judge0:languages');
  assert.equal(messages[0].force,true);
  el('auth-type').value='none';el('auth-type').onchange();
  assert.equal(el('token-control').hidden,true);
  await el('form').onsubmit({preventDefault(){}});
  assert.equal(stored.authType,'none');assert.equal(stored.token,'');assert.equal(el('token').value,'');
  assert.equal(el('save').disabled,false);
}
(async()=>{
  await clientTests();
  await uiTests();
  console.log('PASS: all authentication headers on about/languages/submit/poll, status-only connection test, legacy settings, redaction, permission grant/denial/cleanup, save vs test');
})().catch(error=>{console.error(error);process.exitCode=1;});
