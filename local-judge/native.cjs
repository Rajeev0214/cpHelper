const {spawn,execFileSync}=require('node:child_process');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {cppStandards}=require('../chromium/model.js');
const windows=process.platform==='win32';
const compiler=process.env.PANEL_GXX||'g++';
const encoded=b=>Buffer.from(b).toString('base64');
function probeStandards(version,check=flag=>{
  const probe=require('node:child_process').spawnSync(compiler,[flag,'-x','c++','-fsyntax-only','-'],{
    input:'int main(){}\n',windowsHide:true,timeout:2000,stdio:['pipe','ignore','ignore']
  });
  return probe.status===0;
}){
  const options=cppStandards('C++ (GCC '+version+')');
  return options.filter(option=>check(option.flag)).map(option=>option.flag);
}

function languages(){
  let version;
  for(const args of [['-dumpfullversion','-dumpversion'],['-dumpversion']]){
    try{version=execFileSync(compiler,args,{encoding:'utf8',timeout:5000,windowsHide:true,stdio:['ignore','pipe','ignore']}).trim();}catch{continue;}
    if(/^\d+(\.\d+){0,3}$/.test(version))return [{id:1001,name:'C++ (GCC '+version+')',supportedFlags:probeStandards(version)}];
  }
  throw Error('Cannot launch g++. Check g++ --version or set PANEL_GXX to the full compiler path.');
}
function runProcess(file,args,cwd,input,timeout,signal,limit=65536){
  return new Promise((resolve,reject)=>{
    const start=performance.now(),out=[],err=[];
    const child=spawn(file,args,{cwd,windowsHide:true,shell:false,detached:!windows,stdio:'pipe'});
    let size=0,reason='',closed=false;
    function terminate(cause){
      if(reason||closed)return;
      reason=cause;
      if(!child.pid)return;
      if(windows){
        const killer=spawn(path.join(process.env.SystemRoot,'System32','taskkill.exe'),['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore',timeout:2000});
        killer.on('error',()=>child.kill()).on('close',()=>{if(!closed)child.kill();});
      }else{
        try{process.kill(-child.pid,'SIGKILL');}catch{child.kill('SIGKILL');}
      }
      child.stdout.destroy();child.stderr.destroy();child.stdin.destroy();
    }
    const timer=setTimeout(()=>terminate('timeout'),timeout);
    const abort=()=>terminate('stop');
    signal.addEventListener('abort',abort,{once:true});
    if(signal.aborted)abort();
    for(const [stream,chunks] of [[child.stdout,out],[child.stderr,err]]){
      stream.on('data',chunk=>{
        if(reason)return;
        const take=Math.min(limit-size,chunk.length);
        if(take)chunks.push(chunk.subarray(0,take));
        size+=take;
        if(take<chunk.length)terminate('output');
      });
    }
    child.stdin.on('error',()=>{});
    child.on('error',()=>reject(Error('Process launch failed.')));
    child.on('close',(code,exitSignal)=>{
      closed=true;clearTimeout(timer);signal.removeEventListener('abort',abort);
      resolve({code,exitSignal,reason,out:Buffer.concat(out),err:Buffer.concat(err),time:((performance.now()-start)/1000).toFixed(3)});
    });
    child.stdin.end(input);
  });
}
function createNativeRunner(language,launch=runProcess){
  const controllers=new Set();
  let stopping=false;
  return {stop(){stopping=true;for(const c of controllers)c.abort();},async run(job){
    if(job.language_id!==1001||job.compiler_options&&!cppStandards(language.name,language.supportedFlags).some(x=>x.flag===job.compiler_options))throw Error('Invalid compiler options.');
    const controller=new AbortController();
    const {signal}=controller;
    const dir=await fs.mkdtemp(path.join(os.tmpdir(),'panel-lab-'));
    try{
      if(stopping)throw Error("Local runner stopped.");
      controllers.add(controller);
      const exe=path.join(dir,windows?'program.exe':'program');
      await fs.writeFile(path.join(dir,'main.cpp'),Buffer.from(job.source_code,'base64'),{mode:0o600});
      const flags=job.compiler_options?[job.compiler_options]:[];
      const c=await launch(compiler,[...flags,'-O2','main.cpp','-o',exe],dir,'',12000,signal);
      const compile_output=encoded(Buffer.concat([c.out,c.err]));
      if(c.reason||c.code!==0||signal.aborted)return {status:{id:6},compile_output,message:encoded(c.reason?'Compiler stopped ('+c.reason+').':'Compilation failed.')};
      const r=await launch(exe,[],dir,Buffer.from(job.stdin,'base64'),3000,signal);
      const segfault=!r.reason && (r.exitSignal==='SIGSEGV' || r.code===3221225477 || r.code===-1073741819);
      const id=segfault?7:r.reason==='timeout'?5:r.reason==='output'?15:r.code===0&&!r.reason?3:11;
      return {status:{id},stdout:encoded(r.out),stderr:encoded(r.err),compile_output,time:r.time,memory:null,
        message:encoded(id===3?'':r.reason?'Execution stopped ('+r.reason+').':r.exitSignal?'Signal '+r.exitSignal:'Exit code '+r.code)};
    }finally{
      controllers.delete(controller);
      await fs.rm(dir,{recursive:true,force:true,maxRetries:4,retryDelay:100});
    }
  }};
}
module.exports={probeStandards,languages,createNativeRunner,runProcess};
