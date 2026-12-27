(function(root) {
  const families = {
    cpp: {label:"C++", file:"main.cpp", boilerplate:"#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n\n    return 0;\n}\n"},
    c: {label:"C", file:"main.c", boilerplate:"#include <stdio.h>\n\nint main(void) {\n    return 0;\n}\n"},
    java: {label:"Java", file:"Main.java", boilerplate:"import java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n    }\n}\n"},
    python: {label:"Python", file:"main.py", boilerplate:"import sys\n\ndef main():\n    pass\n\nif __name__ == '__main__':\n    main()\n"},
    javascript: {label:"JavaScript", file:"main.js", boilerplate:"const fs = require('fs');\nconst input = fs.readFileSync(0, 'utf8').trim();\n\n"}
  };
  function familyOf(name) {
    if (/^C\+\+(?:\s|$)/i.test(name)) return "cpp";
    if (/^C(?:\s|$)/i.test(name)) return "c";
    if (/^Java(?:\s|$)/i.test(name)) return "java";
    if (/^(?:Python|PyPy)(?:\s|$)/i.test(name)) return "python";
    if (/^JavaScript(?:\s|$)/i.test(name)) return "javascript";
    return null;
  }
  function groupLanguages(list) {
    const groups = Object.fromEntries(Object.keys(families).map(k => [k, []]));
    for (const item of list || []) {
      if (!Number.isInteger(item?.id) || typeof item.name !== "string" || item.is_archived) continue;
      const key = familyOf(item.name);
      if (key && !groups[key].some(x=>x.id===item.id)) groups[key].push({id:item.id,name:item.name,...(Array.isArray(item.supportedFlags)?{supportedFlags:item.supportedFlags}:{})});
    }
    return groups;
  }
  // Judge0 lists compiler builds, not language standards. Use conservative
  // compiler-family/version mappings, never fabricate a Judge0 language ID.
  function cppStandards(compilerName,supportedFlags) {
    const match=/^C\+\+\s*\((GCC|Clang)\s+(\d+)(?:[.\s)]|$)/i.exec(compilerName||"");
    if(!match) return [];
    const gcc=match[1].toLowerCase()==="gcc", major=Number(match[2]);
    const options=[];
    const add=(standard,flag=standard,partial=false)=>options.push({standard,flag:"-std=gnu++"+flag,label:"GNU C++"+standard+(partial?" (partial support)":"")});
    if(major>=(gcc?5:4)){add("11");add("14");}
    if(major>=(gcc?7:5))add("17");
    if(major>=(gcc?8:7))add("20",major>=(gcc?10:11)?"20":"2a",true);
    if(major>=(gcc?11:12))add("23",major>=(gcc?13:17)?"23":"2b",true);
    return Array.isArray(supportedFlags)?options.filter(o=>supportedFlags.includes(o.flag)):options;
  }
  function preferredCppStandard(options,preferred) {
    return options.find(x=>x.standard===preferred)||options.find(x=>x.standard==="17")||options.at(-1)||null;
  }
  function problemScope(url) {
    try {
      const u = new URL(url);
      if (!["http:","https:"].includes(u.protocol)) return null;
      const host=u.hostname.toLowerCase().replace(/^www\./,"");
      const pathname=u.pathname.replace(/\/$/,"");
      let m;
      if (host==="codeforces.com") {
        // EDU and group practice wrap the same contest ID in a longer path.
        const contest=pathname.match(/^\/(?:edu\/course\/\d+\/lesson\/\d+\/(?:\d+\/)?practice\/|group\/[\w-]+\/)?(?:contest|gym)\/(\d+)\/problem\/([A-Za-z0-9]+)$/);
        const problem=contest || pathname.match(/^\/problemset\/problem\/(\d+)\/([A-Za-z0-9]+)$/);
        if(problem){
          const [,id,index]=problem;
          return {key:"https://codeforces.com/problemset/problem/"+id+"/"+index,label:"Codeforces \u00b7 "+id+index,fileStem:id+"_"+index};
        }
        if((m=pathname.match(/^\/problemsets\/([\w-]+)\/problem\/(\d+)\/([A-Za-z0-9]+)$/))){
          return {key:"https://codeforces.com"+pathname,label:"Codeforces \u00b7 "+m[1]+" "+m[3],fileStem:m.slice(1).join("_")};
        }
      }
      if (host==="atcoder.jp" && (m=pathname.match(/^\/contests\/([^/]+)\/tasks\/([^/]+)$/))) return {key:"https://atcoder.jp"+pathname,label:"AtCoder · "+m[2],fileStem:m[2].replace(/^([A-Za-z]+)(\d+)(?=_|$)/,"$1_$2")};
      if (host==="cses.fi" && (m=pathname.match(/^\/problemset\/task\/(\d+)$/))) return {key:"https://cses.fi"+pathname,label:"CSES · "+m[1],fileStem:"cses_"+m[1]};
    } catch {}
    return null;
  }
  const draftKey=(scope,language)=>"code:v1:"+scope.key+":"+language;
  function readDraft(storage,scope,language) {
    const value=storage.getItem(draftKey(scope,language));
    return value===null ? families[language].boilerplate : value;
  }
  function solutionFilename(scope,language) {
    const fallback=families[language].file;
    // Java's public class Main requires Main.java.
    if(language==="java" || !scope?.fileStem) return fallback;
    const stem=scope.fileStem.replace(/[^A-Za-z0-9_-]/g,"_").slice(0,100);
    return stem ? stem+fallback.slice(fallback.lastIndexOf(".")) : fallback;
  }
  const exported={families,familyOf,groupLanguages,cppStandards,preferredCppStandard,problemScope,draftKey,readDraft,solutionFilename};
  if(typeof module!=="undefined") module.exports=exported;
  else root.PanelModel=exported;
})(globalThis);
