const assert=require('node:assert/strict');
const fs=require('node:fs');
const crypto=require('node:crypto');
const {createServer}=require('../local-judge/server.cjs');
const {runProcess,createNativeRunner,languages}=require('../local-judge/native.cjs');
const J=require('../chromium/judge0.js');
const extensionId='a'.repeat(32),token=crypto.randomBytes(32).toString('hex');
global.chrome={runtime:{id:extensionId}};
const config={base:J.LOCAL_URL,backend:'local',authType:'x-auth-token',token};
const headers=J.authHeaders(config,config.base);
const source='#include <iostream>\nint main(){int x;std::cin>>x;std::cout<<24-x;}';
async function test(){
  const live=process.argv.includes('--live');
  const langs=live?languages():[{id:1001,name:'C++ (GCC 14.2)',supportedFlags:['-std=gnu++17']}];
  const dirs=new Set();
  const mock=async(file,args,dir,input,ms)=>{
    assert(fs.existsSync(dir));
    if(ms===12000){
      assert(!dirs.has(dir));dirs.add(dir);
      assert.equal(fs.readFileSync(dir+'/main.cpp','utf8'),source);
      assert(args.includes('-std=gnu++17'));
    }else assert.equal(input.toString(),'20');
    return {out:Buffer.from(ms===3000?'4':''),err:Buffer.alloc(0),code:0,time:'0.001'};
  };
  const runner=createNativeRunner(langs[0],live?undefined:mock);
  const service=createServer({runner,languages:langs,token,extensionId});
  await new Promise((resolve,reject)=>service.server.once('error',reject).listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+service.server.address().port;
  // Exercise the real HTTP request handler without network permissions in CI.
  const request=live?fetch:async(url,init)=>{
    const endpoint=new URL(url);
    const req=require('node:stream').Readable.from(init.body?[Buffer.from(init.body)]:[]);
    Object.assign(req,{headers:{...Object.fromEntries(new Headers(init.headers)),host:endpoint.host},method:init.method||'GET',socket:{localPort:Number(endpoint.port)},url:endpoint.pathname+endpoint.search});
    let response;
    await service.server.listeners('request')[0](req,{writeHead(code){this.code=code;},end(body){response=new Response(body,{status:this.code});}});
    return response;
  };
  const transport=(url,init)=>request(url.replace(config.base,base),{...init,headers:{...init.headers,Origin:'chrome-extension://'+extensionId}});
  try{
    assert.equal((await J.testConnection(config,transport)).status,200);
    assert.equal((await J.getLanguages(config,transport)).length,1);
    assert.equal((await request(base+'/about',{headers:{...headers,Origin:'https://example.org'}})).status,403);
    assert.equal((await request(base+'/about',{headers:{...headers,'X-Auth-Token':'bad'}})).status,401);
    assert.equal((await request(base+'/about',{headers:{...headers,'X-Panel-Lab-Id':'b'.repeat(32)}})).status,403);
    const flag=require('../chromium/model.js').cppStandards(langs[0].name,langs[0].supportedFlags).find(x=>x.standard==='17');
    const job={language_id:1001,source_code:source,stdin:'20',compiler_options:flag?.flag};
    await assert.rejects(J.submitCode(config,{...job,compiler_options:'-other'},{fetcher:transport}),/422/);
    await assert.rejects(J.submitCode(config,{...job,language_id:1002},{fetcher:transport}),/422/);
    const busy=async()=>new Response(JSON.stringify({error:'Local runner is busy.',retry_after:2}),{status:503});
    await assert.rejects(J.submitCode(config,job,{fetcher:busy}),e=>e.gateway?.localBusy===true);
    await assert.rejects(J.submitCode({...config,backend:'judge0'},job,{fetcher:busy}),e=>e.gateway?.status===503&&!e.gateway.localBusy);
    const results=await Promise.all(Array.from({length:4},()=>J.runCode(config,job,{fetcher:transport,pollMs:50})));
    for(const result of results){
      assert.equal(result.status.id,3,result.compile_output||result.message);
      assert.equal(result.stdout,'4');
    }
    if(!live)assert.equal(dirs.size,4);
    for(const dir of dirs)assert(!fs.existsSync(dir));
  }finally{await service.stop();}
  const launch=(js,ms)=>runProcess(process.execPath,['-e',js],process.cwd(),'',ms,new AbortController().signal,128);
  assert.equal((await launch('setTimeout(()=>{},5000)',300)).reason,'timeout');
  const limited=await launch("process.stdout.write('x'.repeat(1024))",4000);
  assert.equal(limited.reason,'output');assert.equal(limited.out.length,128);
  console.log('PASS: HTTP handler, auth, origin, C++ restrictions, polling, folder cleanup, process deadlines and output cap. Compiler '+(live?'live':'mocked'));
}
test().catch(error=>{console.error(error.message);process.exitCode=1;});
