const assert=require('node:assert/strict');
const J=require('../chromium/judge0.js');
const M=require('../chromium/model.js');
// Check both draft recognition and the HTTPS content-script match patterns.
const globs=require('../chromium/manifest.json').content_scripts.find(c=>c.js.includes('sample-content.js')).matches;
function recognized(url){
  const scope=M.problemScope(url);
  assert(scope,url);
  const u=new URL(url);
  assert(globs.some(g=>new RegExp('^'+g.replaceAll('.','\\.').replaceAll('*','.*')+'$').test(u.origin+u.pathname+u.search)),url);
  return scope;
}
const cf='https://codeforces.com';
const edu=recognized(cf+'/edu/course/2/lesson/4/1/practice/contest/273169/problem/A?locale=en#statement');
assert.equal(edu.key,recognized(cf+'/contest/273169/problem/A').key);
assert.equal(M.solutionFilename(edu,'cpp'),'273169_A.cpp');
assert.notEqual(edu.key,recognized(cf+'/edu/course/2/lesson/4/1/practice/contest/273169/problem/B').key);
assert.equal(recognized(cf+'/group/Rilx5irOux/contest/562070/problem/A/').key,recognized(cf+'/gym/562070/problem/A').key);
recognized('https://www.codeforces.com/edu/course/2/lesson/5/1/practice/contest/279634/problem/A');
recognized(cf+'/problemsets/acmsguru/problem/99999/100');
recognized('https://atcoder.jp/contests/practice2/tasks/practice2_a?lang=en');
recognized('https://atcoder.jp/contests/abs/tasks/abc086_a');
recognized('https://cses.fi/problemset/task/1646/');
for(const path of ['/edu/course/2/lesson/4/1/practice/contest/273169','/gym/562070/standings','/group/abc/contest/123/submit','/contest/123/problem/A/solutions']){
  assert.equal(M.problemScope(cf+path),null);
}
(async()=>{
  assert.equal(J.normalizeBase('https://example.org/judge0/'),'https://example.org/judge0');
  assert.equal(J.permissionFor('http://localhost:2358'),'http://localhost/*');
  assert.throws(()=>J.normalizeBase('http://example.com'));
  assert.throws(()=>J.normalizeBase('https://user:secret@example.com'));
  assert.throws(()=>J.normalizeBase('https://example.com?a=b'));
  const config={id:'1',base:'https://example.org/judge0',token:'secret'};
  const data=await J.getLanguages(config,async(url,options)=>{
    assert.equal(url,'https://example.org/judge0/languages');
    assert.equal(options.headers['X-Auth-Token'],'secret');
    assert.equal(options.redirect,'error');
    return {ok:true,json:async()=>[{id:1,name:'C++ (GCC 9)'},{id:2,name:'C (GCC 9)'},{id:3,name:'JavaScript (Node.js)'},{id:4,name:'Java (JDK)'},{id:5,name:'Python (3)'},{id:6,name:'C++ (old)',is_archived:true},{id:7,name:'Rust (1)'}]};
  });
  const groups=M.groupLanguages(data);
  assert.deepEqual(groups.cpp.map(x=>x.id),[1]);
  assert.deepEqual(groups.c.map(x=>x.id),[2]);
  assert.deepEqual(groups.javascript.map(x=>x.id),[3]);
  assert.deepEqual(groups.java.map(x=>x.id),[4]);
  assert.deepEqual(groups.python.map(x=>x.id),[5]);
  const modern=M.cppStandards('C++ (GCC 14.1.0)');
  assert.deepEqual(modern.map(x=>x.standard),['11','14','17','20','23']);
  assert.equal(modern.at(-1).flag,'-std=gnu++23');
  assert.equal(M.preferredCppStandard(modern,null).standard,'17');
  assert.equal(M.preferredCppStandard(modern,'23').standard,'23');
  const older=M.cppStandards('C++ (GCC 9.2.0)');
  assert.equal(older.at(-1).flag,'-std=gnu++2a');
  assert.equal(M.preferredCppStandard(older,'23').standard,'17');
  assert.equal(M.cppStandards('C++ (GCC 11.2.0)').at(-1).flag,'-std=gnu++2b');
  assert.equal(M.cppStandards('C++ (GCC 7.4.0)').at(-1).standard,'17');
  assert.equal(M.cppStandards('C++ (Clang 7.0.1)').at(-1).flag,'-std=gnu++2a');
  assert.equal(M.cppStandards('C++ (Clang 18.1.8)').at(-1).flag,'-std=gnu++23');
  assert.deepEqual(M.cppStandards('C++ (Unknown)'),[]);
  assert.deepEqual(M.cppStandards('Java (JDK 17)'),[]);
  assert(J.isFresh({configId:'1',languages:data,fetchedAt:100},config,100+J.DAY-1));
  assert(!J.isFresh({configId:'1',languages:data,fetchedAt:100},config,100+J.DAY));
  assert(!J.isFresh({configId:'2',languages:data,fetchedAt:100},config,200));
  await assert.rejects(J.getLanguages(config,async()=>({ok:false,status:401})),/401/);
  await assert.rejects(J.getLanguages(config,async()=>({ok:true,json:async()=>({})})),/invalid language list/);
  assert.equal(M.problemScope('https://codeforces.com/contest/123/problem/A').key,M.problemScope('https://codeforces.com/problemset/problem/123/A#x').key);
  assert.notEqual(M.problemScope('https://cses.fi/problemset/task/1068').key,M.problemScope('https://cses.fi/problemset/task/1069').key);
  assert.equal(M.problemScope('https://example.com/problemset/task/1068'),null);
  const abc=M.problemScope('https://atcoder.jp/contests/abc489/tasks/abc489_d?lang=en');
  assert.equal(M.solutionFilename(abc,'cpp'),'abc_489_d.cpp');
  assert.equal(M.solutionFilename(abc,'python'),'abc_489_d.py');
  assert.equal(M.solutionFilename(abc,'c'),'abc_489_d.c');
  assert.equal(M.solutionFilename(abc,'javascript'),'abc_489_d.js');
  assert.equal(M.solutionFilename(abc,'java'),'Main.java');
  assert.equal(M.solutionFilename(M.problemScope('https://codeforces.com/contest/123/problem/A'),'cpp'),'123_A.cpp');
  assert.equal(M.solutionFilename(M.problemScope('https://codeforces.com/problemset/problem/123/A'),'cpp'),'123_A.cpp');
  assert.equal(M.solutionFilename(M.problemScope('https://cses.fi/problemset/task/1068'),'cpp'),'cses_1068.cpp');
  assert.equal(M.solutionFilename(M.problemScope('https://atcoder.jp/contests/practice/tasks/practice_1'),'cpp'),'practice_1.cpp');
  const unicode='caf\u00e9 \u0928\u092e\u0938\u094d\u0924\u0947 \u{1F600}';
  const submission={language_id:105,source_code:'// '+unicode+'\nint main(){}',stdin:unicode+'\n1\n2\n',compiler_options:'-std=gnu++23'};
  const requests=[];
  const encoded=s=>Buffer.from(s,'utf8').toString('base64');
  const execution=await J.runCode(config,submission,{sleep:async()=>{},fetcher:async(url,options)=>{
    requests.push({url,options});
    assert.equal(options.headers['X-Auth-Token'],'secret');
    if(options.method==='POST')return {ok:true,json:async()=>({token:'submitted-token'})};
    if(requests.length===2)return {ok:true,json:async()=>({status:{id:2,description:'Processing'}})};
    return {ok:true,json:async()=>({status:{id:3,description:'Accepted'},stdout:encoded('\ufeff'+unicode+'\n'),stderr:encoded(unicode),compile_output:encoded(unicode),message:encoded(unicode),time:'0.001',memory:1000})};
  }});
  assert.equal(requests.length,3);
  assert.equal(requests[0].url,'https://example.org/judge0/submissions?base64_encoded=true&wait=false');
  const submitted=JSON.parse(requests[0].options.body);
  assert.equal(submitted.compiler_options,'-std=gnu++23');
  assert.equal(submitted.source_code,encoded(submission.source_code));
  assert.equal(submitted.stdin,encoded(submission.stdin));
  assert.equal(execution.stdout,'\ufeff'+unicode+'\n');
  assert.equal(execution.stderr,unicode);
  assert.equal(execution.compile_output,unicode);
  assert.equal(execution.message,unicode);
  assert.equal(execution.memory,1000);
  assert.equal(submitted.language_id,105);
  assert(requests[1].url.includes('/submissions/submitted-token?base64_encoded=true'));
  assert.equal(execution.time,'0.001');
  let rejected=0;
  await assert.rejects(J.runCode(config,submission,{fetcher:async()=>{rejected++;return {ok:false,status:422,json:async()=>({compiler_options:['not allowed']})};}}),/rejected compiler options -std=gnu\+\+23.*422.*not allowed/);
  assert.equal(rejected,1,'never retry without compiler options');
  await assert.rejects(J.runCode(config,submission,{fetcher:async()=>({ok:false,status:403,json:async()=>({error:'compiler options are disabled'})})}),/rejected compiler options/);
  await assert.rejects(J.runCode(config,submission,{fetcher:async()=>({ok:false,status:429,json:async()=>({message:'rate limited'})})}),/HTTP 429/);
  for(const status of [502,503,504]){
    let gatewayCalls=0;
    const raw=JSON.stringify({cloudflare_error:true,retry_after:60,ray_id:'abc123',detail:'origin_bad_gateway'});
    await assert.rejects(J.runCode(config,submission,{fetcher:async()=>{gatewayCalls++;return {ok:false,status,text:async()=>raw};}}),error=>error.message==='Judge server unavailable'&&error.gateway.status===status&&error.gateway.retryAfter===60&&error.gateway.details==='HTTP '+status+'\n'+raw);
    assert.equal(gatewayCalls,1,'gateway failures must not resubmit automatically');
  }
  await assert.rejects(J.submitCode(config,submission,{fetcher:async()=>({ok:false,status:502,text:async()=>'<html>gateway unavailable</html>'})}),e=>e.gateway.details.includes('<html>gateway unavailable</html>'));
  await assert.rejects(J.runCode(config,submission,{fetcher:async()=>{throw Error('offline');}}),/Could not reach Judge0/);
  await assert.rejects(J.runCode(config,submission,{deadlineMs:0}),/timed out/);
  for(const [id,description] of [[5,'Time Limit Exceeded'],[6,'Compilation Error'],[11,'Runtime Error']]){
    const result=await J.runCode(config,{...submission,language_id:62,compiler_options:undefined},{fetcher:async(url,options)=>{
      if(options.method==='POST'){assert(!Object.hasOwn(JSON.parse(options.body),'compiler_options'));return {ok:true,json:async()=>({token:'test-token'})};}
      return {ok:true,json:async()=>({status:{id,description},compile_output:encoded('diagnostic'),stderr:encoded('error')})};
    }});
    assert.equal(result.status.id,id);assert.equal(result.compile_output,'diagnostic');
  }
  console.log('PASS: URL normalization, cache TTL/config isolation, authenticated languages, errors, grouping and problem identity');
})().catch(error=>{console.error(error);process.exitCode=1;});
