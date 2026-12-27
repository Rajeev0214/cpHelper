const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const native=require('./native.cjs');
const {cppStandards}=require('../chromium/model.js');
const PORT=2358;
const TOKEN_FILE=path.join(require('node:os').homedir(),'.panel-lab-token');
const MAX_INPUT=131072,MAX_BODY=400000,MAX_OUTPUT=65536,MAX_RESULTS=64,TTL=600000;
const statuses={1:'In Queue',2:'Processing',3:'Accepted',5:'Time Limit Exceeded',6:'Compilation Error',7:'Runtime Error (SIGSEGV)',11:'Runtime Error (NZEC)',13:'Internal Error',15:'Output Limit Exceeded'};
const TEXT_FIELDS=['stdout','stderr','compile_output','message'];
const allowedIds=new Set([1001]);
const encode=value=>Buffer.from(value,'utf8').toString('base64');

function tokenFromFile(file=TOKEN_FILE){
  try{
    fs.writeFileSync(file,crypto.randomBytes(32).toString('hex')+'\n',{flag:'wx',mode:0o600});
  }catch(error){if(error.code!=='EEXIST')throw error;}
  const token=fs.readFileSync(file,'utf8').trim();
  if(!/^[a-f0-9]{64}$/.test(token))throw Error('Invalid local token file. Use a generated 64-character token.');
  return token;
}
function safeEqual(value,key){
  if(typeof value!=='string'||value.length!==key.length)return false;
  const left=Buffer.from(value),right=Buffer.from(key);
  return left.length===right.length&&crypto.timingSafeEqual(left,right);
}
function canonicalBase64(value,max=MAX_INPUT){
  if(typeof value!=='string'||value.length>Math.ceil(max/3)*4||! /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value))throw Error('Invalid Base64 or input too large.');
  const bytes=Buffer.from(value,'base64');
  if(bytes.length>max||bytes.toString('base64')!==value)throw Error('Invalid Base64 or input too large.');
  return value;
}
function status(id){return {id,description:statuses[id]};}
function internalError(){return {status:status(13),stdout:'',stderr:'',compile_output:'',message:encode('Local execution failed. Check g++ and your temporary directory.'),time:null,memory:null};}
function validateResult(raw){
  if(!raw||!Number.isInteger(raw.status?.id)||raw.status.id<=2||!statuses[raw.status.id])return internalError();
  try{
    const result={status:status(raw.status.id)};
    for(const field of TEXT_FIELDS)result[field]=canonicalBase64(raw[field]??'',MAX_OUTPUT);
    result.time=typeof raw.time==='string'&&/^\d{1,3}\.\d{3}$/.test(raw.time)?raw.time:null;
    result.memory=Number.isSafeInteger(raw.memory)&&raw.memory>=0?raw.memory:null;
    return result;
  }catch{return internalError();}
}
function validatedLanguages(data){
  if(!Array.isArray(data)||data.length!==1||new Set(data.map(l=>l?.id)).size!==1||!data.every(l=>allowedIds.has(l?.id)&&typeof l.name==='string'&&l.name.length<=120))throw Error('Runner language discovery failed. Check g++.');
  return data.map(l=>({id:l.id,name:l.name,supportedFlags:l.supportedFlags??[],is_archived:false}));
}
function validateJob(body,languages,base64){
  if(!body||typeof body!=='object'||Array.isArray(body))throw Error('Expected a JSON object.');
  if(Object.keys(body).some(k=>!['language_id','source_code','stdin','compiler_options'].includes(k)))throw Error('Unsupported submission field.');
  const compiler=languages.find(l=>l.id===body.language_id);
  if(!compiler)throw Error('Unknown language_id. Refresh languages.');
  function text(value){
    if(base64)return canonicalBase64(value);
    if(typeof value!=='string'||Buffer.byteLength(value)>MAX_INPUT)throw Error('Invalid input or input too large.');
    return encode(value);
  }
  const flag=body.compiler_options;
  if(flag!==undefined&&flag!==null&&flag!==''&&(typeof flag!=='string'||compiler.id!==1001||!cppStandards(compiler.name,compiler.supportedFlags).some(x=>x.flag===flag))){
    const error=Error('Compiler options must be a supported GNU C++ standard flag.');error.compiler=true;throw error;
  }
  return {language_id:compiler.id,source_code:text(body.source_code),stdin:text(body.stdin??''),...(flag?{compiler_options:flag}:{})};
}
async function readJson(req){
  // Limit both declared and streamed body lengths.
  if(Number(req.headers['content-length'])>MAX_BODY)throw Error('Request body is too large.');
  const chunks=[];let size=0;
  for await(const chunk of req){size+=chunk.length;if(size>MAX_BODY)throw Error('Request body is too large.');chunks.push(chunk);}
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw Error('Invalid JSON.');}
}
function send(res,code,value,headers={}){
  res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers});
  res.end(JSON.stringify(value));
}
function createServer({runner,languages,token,extensionId,now=Date.now}){
  if(!/^[a-p]{32}$/.test(extensionId))throw Error('Invalid extension ID.');
  languages=validatedLanguages(languages);
  if(typeof token!=='string'||token.length<32)throw Error('Local API token required.');
  const jobs=new Map();const active=new Set(), maxActive=4;
  function prune(){
    for(const [id,job] of jobs)if(job.doneAt!==null&&now()-job.doneAt>=TTL)jobs.delete(id);
    while(jobs.size>=MAX_RESULTS){
      const oldest=[...jobs].find(([,job])=>job.doneAt!==null);
      if(!oldest)break;
      jobs.delete(oldest[0]);
    }
  }
  function accept(job){
    prune();
    const id=crypto.randomUUID(),record={result:{status:status(1)},doneAt:null};
    jobs.set(id,record);
    const task=new Promise(resolve=>setImmediate(resolve)).then(async()=>{
      record.result={status:status(2)};
      try{record.result=validateResult(await runner.run(job));}
      catch{record.result=internalError();}
      finally{record.doneAt=now();active.delete(task);}
    });
    active.add(task);
    return id;
  }
  const server=http.createServer({requestTimeout:10000,headersTimeout:5000,keepAliveTimeout:3000,maxHeaderSize:8192},async(req,res)=>{
    // Explicit loopback Host check blocks DNS rebinding. Reject ordinary
    // web origins even if they somehow know the token. Extension pages
    // and service workers use their host permission, not wildcard CORS.
    const port=req.socket.localPort;
    if(!['127.0.0.1:'+port,'localhost:'+port].includes(req.headers.host))return send(res,403,{error:'Loopback host required.'});
    const expected='chrome-extension://'+extensionId;
    if(req.headers['x-panel-lab-id']!==extensionId||(req.headers.origin!==undefined&&req.headers.origin!==expected))return send(res,403,{error:'Panel Lab origin required.'});
    if(!safeEqual(req.headers['x-auth-token'],token)&&!safeEqual(req.headers.authorization,'Bearer '+token))return send(res,401,{error:'Local API authentication required.'});
    let url;
    try{url=new URL(req.url,'http://127.0.0.1:'+port);}catch{return send(res,400,{error:'Invalid request.'});}
    const b64=url.searchParams.get('base64_encoded')==='true';
    if(req.method==='GET'&&url.pathname==='/about')return send(res,200,{name:'Panel Lab Local Judge',version:'1.0.0',api:'Judge0-compatible subset'});
    if(req.method==='GET'&&url.pathname==='/languages')return send(res,200,languages);
    if(req.method==='POST'&&url.pathname==='/submissions'){
      if(url.searchParams.get('wait')==='true')return send(res,400,{error:'Only asynchronous submissions are supported.'});
      if(active.size>=maxActive)return send(res,503,{error:'Local runner is busy.',retry_after:2},{'Retry-After':'2'});
      if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return send(res,415,{error:'Expected application/json.'});
      let job;
      try{job=validateJob(await readJson(req),languages,b64);}
      catch(error){if(!res.destroyed)return send(res,422,error.compiler?{compiler_options:[error.message]}:{error:error.message});return;}
      // Recheck after the awaited body read, to enforce the concurrency limit.
      if(active.size>=maxActive)return send(res,503,{error:'Local runner is busy.',retry_after:2},{'Retry-After':'2'});
      return send(res,201,{token:accept(job)});
    }
    const match=/^\/submissions\/([a-f0-9-]{36})$/.exec(url.pathname);
    if(req.method==='GET'&&match){
      // Expire results, but do not evict a still-readable result at the cap.
      for(const [id,job] of jobs)if(job.doneAt!==null&&now()-job.doneAt>=TTL)jobs.delete(id);
      const job=jobs.get(match[1]);
      if(!job)return send(res,404,{error:'Submission not found or expired.'});
      const value={...job.result};
      if(!b64)for(const field of TEXT_FIELDS)if(typeof value[field]==='string')value[field]=Buffer.from(value[field],'base64').toString('utf8');
      return send(res,200,value);
    }
    return send(res,404,{error:'Endpoint not supported.'});
  });
  const expiry=setInterval(()=>{
    for(const [id,job] of jobs)if(job.doneAt!==null&&now()-job.doneAt>=TTL)jobs.delete(id);
  },60000);
  expiry.unref();
  server.maxConnections=32;
  server.on('clientError',(_error,socket)=>socket.destroy());
  return {server,async stop(){clearInterval(expiry);const closing=new Promise(resolve=>server.close(resolve));server.closeAllConnections();runner.stop?.();await Promise.allSettled(active);await closing;}};
}
async function main(){
  const extensionId=process.argv[2];
  if(!/^[a-p]{32}$/.test(extensionId||'')){console.error('Usage: npm run local -- <Panel Lab extension ID>');process.exitCode=1;return;}
  console.warn('NO SANDBOX. Only run trusted C++ code. Programs have your account permissions.');
  let languages;
  try{languages=native.languages();}catch(error){console.error(error.message);process.exitCode=1;return;}
  const runner=native.createNativeRunner(languages[0]);
  const token=tokenFromFile();
  const service=createServer({runner,languages,token,extensionId});
  service.server.on('error',()=>{console.error('Could not bind the local API. Check whether port 2358 is already in use.');process.exitCode=1;});
  service.server.listen(PORT,'127.0.0.1',()=>console.log('Panel Lab Local Judge listening on http://127.0.0.1:2358 (authentication required). Copy the token from your home folder (.panel-lab-token); do not share it.'));
  let stopping=false;
  for(const event of ['SIGINT','SIGTERM'])process.on(event,async()=>{if(stopping)return;stopping=true;await service.stop();});
}
if(require.main===module)main().catch(()=>{console.error('Local API could not start. Check g++ and the local token file.');process.exitCode=1;});
module.exports={createServer,validateJob,validateResult,validatedLanguages,tokenFromFile,PORT,TOKEN_FILE};
