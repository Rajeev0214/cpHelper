(function(root) {
  const DAY=86400000;
  const LOCAL_URL='http://127.0.0.1:2358';
  function normalizeBase(value) {
    let url;
    try{url=new URL(value.trim());}catch{throw Error("Enter a valid HTTP(S) API base URL.");}
    if (!["https:","http:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw Error("Enter an HTTP(S) API base URL without credentials, query or fragment.");
    if(!url.hostname||url.hostname.includes('*'))throw Error("Enter a specific Judge0 hostname, not a wildcard.");
    if(url.protocol==="http:"&&!["localhost","127.0.0.1","[::1]"].includes(url.hostname)) throw Error("Use HTTPS for remote Judge0 servers.");
    return url.href.replace(/\/+$/,"");
  }
  function permissionFor(base) { const url=new URL(base); return url.protocol+"//"+url.hostname+"/*"; }
  const isFresh=(cache,config,now=Date.now())=>Boolean(cache && config && cache.configId===config.id && Array.isArray(cache.languages) && now-cache.fetchedAt>=0 && now-cache.fetchedAt<DAY);
  // Compatibility with the settings format used before v5.0.3.
  function authSettings(config={}) {
    let token=typeof config.token==='string'?config.token.trim():'';
    const authType=config.authType??(!token?'none':config.header==='Authorization'?'bearer':config.header==='X-RapidAPI-Key'?'rapidapi':'x-auth-token');
    if(!['none','x-auth-token','bearer','rapidapi'].includes(authType))throw Error('Select a supported authentication type.');
    if(authType==='none')return {authType,token:''};
    if(authType==='bearer')token=token.replace(/^Bearer\s+/i,'').trim();
    return {authType,token};
  }
  function authHeaders(config,base) {
    const headers={Accept:"application/json"};
    if(config.backend==='local'){
      if(base!==LOCAL_URL||config.authType!=='x-auth-token')throw Error('Invalid local runner settings.');
      headers['X-Panel-Lab-Id']=chrome.runtime.id;
    }
    const {authType,token}=authSettings(config);
    if(authType==='none')return headers;
    if(!token)throw Error('Enter the API key or token for the selected authentication type.');
    if(!/^[\x21-\x7e]+$/.test(token))throw Error('Enter a valid API key or token without whitespace or control characters.');
    if(authType==='x-auth-token')headers['X-Auth-Token']=token;
    if(authType==='bearer')headers.Authorization='Bearer '+token;
    if(authType==='rapidapi'){
      headers['X-RapidAPI-Key']=token;
      headers['X-RapidAPI-Host']=new URL(base).hostname;
    }
    return headers;
  }
  function connectionError(error){
    return Error(error?.name==='TimeoutError'||error?.name==='AbortError'?'Judge0 API request timed out.':'Could not reach Judge0. Check the URL, network and host permission.');
  }
  async function testConnection(config,fetcher=fetch){
    const base=normalizeBase(config.base),headers=authHeaders(config,base);
    let response;
    try{response=await fetcher(base+'/about',{method:'GET',headers,redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(10000)});}
    catch(error){throw connectionError(error);}
    // Only report the status. Never inspect or display a response body here.
    return {ok:response.ok,status:response.status};
  }
  async function getLanguages(config,fetcher=fetch) {
    const base=normalizeBase(config.base);
    const headers=authHeaders(config,base);
    let response;
    try{response=await fetcher(base+"/languages",{headers,redirect:"error",credentials:"omit",signal:AbortSignal.timeout(15000)});}
    catch(error){throw connectionError(error);}
    if(!response.ok) throw Error("Judge0 returned HTTP "+response.status+". Check API URL and token.");
    let data;
    try{data=await response.json();}catch{throw Error('Judge0 returned an invalid language list.');}
    if(!Array.isArray(data)||!data.every(x=>Number.isInteger(x?.id)&&typeof x.name==="string")) throw Error("Judge0 returned an invalid language list.");
    if(config.backend==='local'&&data.some(l=>!Array.isArray(l.supportedFlags)))throw Error('Restart the updated local runner and refresh languages.');
    return data.map(({id,name,is_archived,supportedFlags})=>({id,name,is_archived:Boolean(is_archived),...(config.backend==='local'?{supportedFlags}: {})}));
  }
  const encode=value=>btoa(Array.from(new TextEncoder().encode(value),byte=>String.fromCharCode(byte)).join(''));
  function decode(value){
    if(value==null)return '';
    if(typeof value!=='string')throw Error('Judge0 returned invalid Base64 output.');
    try{return new TextDecoder('utf-8',{ignoreBOM:true}).decode(Uint8Array.from(atob(value),char=>char.charCodeAt(0)));}
    catch{throw Error('Judge0 returned invalid Base64 output.');}
  }
  function redact(value,config){
    const token=authSettings(config).token;
    if(!token)return value;
    const variants=[token,JSON.stringify(token).slice(1,-1),encodeURIComponent(token)];
    return [...new Set(variants)].sort((a,b)=>b.length-a.length).reduce((text,secret)=>text.split(secret).join('[redacted]'),value);
  }
  function apiError(response,data,flag,config) {
    if([502,503,504].includes(response.status)){
      const hint=data?.retry_after??response.headers?.get('Retry-After');
      const seconds=Number(hint), date=typeof hint==='string'?Date.parse(hint):NaN;
      const wait=Number.isFinite(seconds)&&seconds>0?Math.ceil(seconds):Number.isFinite(date)?Math.max(0,Math.ceil((date-Date.now())/1000)):0;
      const raw=typeof data==='string'?data:JSON.stringify(data??{},null,2);
      const safe=redact(raw,config);
      const error=Error('Judge server unavailable');
      error.gateway={status:response.status,retryAfter:wait,details:'HTTP '+response.status+'\n'+safe.slice(0,32768)+(safe.length>32768?'\n[Response truncated]':'')};
      if(config.backend==='local' && response.status===503 && data?.error==='Local runner is busy.'){
        error.gateway.localBusy=true;
      }
      return error;
    }
    const detail=JSON.stringify(data||{});
    const safe=redact(detail,config).slice(0,1200);
    const rejected=flag&&/compiler.options|compiler flags/i.test(detail);
    const prefix=rejected?'Judge0 rejected compiler options '+flag:'Judge0 request failed'+(flag?' (submitted with '+flag+')':'');
    return Error(prefix+' — HTTP '+response.status+(safe==='{}'?'':': '+safe)+(rejected?'. Enable compiler options on the server or choose a compatible API. No fallback was run.':''));
  }
  async function requestJson(config,url,options,flag,fetcher=fetch,timeout=10000){
    let response;
    try{response=await fetcher(url,{...options,redirect:'error',credentials:'omit',signal:AbortSignal.timeout(timeout)});}
    catch(error){throw connectionError(error);}
    let data;
    if([502,503,504].includes(response.status)&&typeof response.text==='function'){
      let raw='';try{raw=await response.text();}catch{}
      try{data=JSON.parse(raw);}catch{data=raw;}
      const error=apiError(response,data,flag,config);
      if(raw){const safe=redact(raw,config);error.gateway.details='HTTP '+response.status+'\n'+safe.slice(0,32768)+(safe.length>32768?'\n[Response truncated]':'');}
      throw error;
    }
    try{data=await response.json();}catch(error){if(!response.ok)throw apiError(response,null,flag,config);if(error.name==='TimeoutError'||error.name==='AbortError')throw Error('Judge0 API request timed out.');throw Error('Judge0 returned invalid JSON.');}
    if(!response.ok)throw apiError(response,data,flag,config);
    if(data?.error||data?.compiler_options)throw apiError(response,data,flag,config);
    return data;
  }
  async function submitCode(config,submission,{fetcher=fetch,timeout=10000}={}){
    const base=normalizeBase(config.base), headers=authHeaders(config,base);
    const flag=submission.compiler_options;
    const body={language_id:submission.language_id,source_code:encode(submission.source_code),stdin:encode(submission.stdin)};
    if(flag)body.compiler_options=flag;
    const created=await requestJson(config,base+'/submissions?base64_encoded=true&wait=false',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body)},flag,fetcher,timeout);
    if(typeof created?.token!=='string'||!created.token)throw Error('Judge0 returned no submission token.');
    return created.token;
  }
  async function getSubmission(config,token,{fetcher=fetch,timeout=10000}={}){
    const base=normalizeBase(config.base),headers=authHeaders(config,base);
    const url=base+'/submissions/'+encodeURIComponent(token)+'?base64_encoded=true&fields=status,stdout,stderr,compile_output,message,time,memory';
    const result=await requestJson(config,url,{headers},null,fetcher,timeout);
    if(!Number.isInteger(result?.status?.id)||result.status.id<1)throw Error('Judge0 returned an invalid execution status.');
    if(result.status.id<=2)return {status:result.status};
    return {status:result.status,time:result.time??null,memory:result.memory??null,stdout:decode(result.stdout),stderr:decode(result.stderr),compile_output:decode(result.compile_output),message:decode(result.message)};
  }
  async function runCode(config,submission,{fetcher=fetch,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms)),deadlineMs=30000,pollMs=750}={}) {
    const deadline=Date.now()+deadlineMs;
    function timeout(){
      const remaining=deadline-Date.now();
      if(remaining<=0)throw Error('Judge0 timed out waiting for a result. The submission may still be running.');
      return Math.min(10000,remaining);
    }
    const token=await submitCode(config,submission,{fetcher,timeout:timeout()});
    while(Date.now()<deadline){
      const result=await getSubmission(config,token,{fetcher,timeout:timeout()});
      timeout();
      if(result.status.id>2)return result;
      await sleep(Math.min(pollMs,Math.max(0,deadline-Date.now())));
    }
    throw Error('Judge0 timed out waiting for a result. The submission may still be running.');
  }
  const exported={DAY,LOCAL_URL,normalizeBase,permissionFor,isFresh,authSettings,authHeaders,testConnection,getLanguages,submitCode,getSubmission,runCode};
  if(typeof module!=="undefined") module.exports=exported;
  else root.Judge0=exported;
})(globalThis);

