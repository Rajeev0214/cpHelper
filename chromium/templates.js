(function(root) {
  const key = 'panelTemplates';
  function validate(data, families) {
    if (data?.version !== 1 || !Array.isArray(data.templates))
      throw Error('Choose a Panel Lab templates JSON backup.');
    const ids = new Set(), defaults = new Set();
    const templates = data.templates.map(({id,name,language,tags,code,isDefault=false}, index) => {
      if (typeof id !== 'string' || !id || ids.has(id) ||
          typeof name !== 'string' || !name.trim() ||
          typeof language !== 'string' || !Object.hasOwn(families,language) ||
          !Array.isArray(tags) || !tags.every(t=>typeof t==='string') ||
          typeof code !== 'string' || !code.trim() ||
          typeof isDefault !== 'boolean' || (isDefault && defaults.has(language)))
        throw Error('Invalid template at position '+(index+1)+'.');
      ids.add(id);
      if (isDefault) defaults.add(language);
      return {id,name:name.trim(),language,tags,code,isDefault};
    });
    return {version:1,templates};
  }
  function sameName(a,b) {
    return a.language===b.language && a.name.toLowerCase()===b.name.toLowerCase();
  }
  function merge(items, incoming) {
    let skipped=0, renamed=0, kept=0;
    for (const t of incoming) {
      const matches=items.filter(i=>sameName(i,t));
      if (matches.some(i=>i.code===t.code && JSON.stringify(i.tags)===JSON.stringify(t.tags))) {
        skipped++;
        continue;
      }
      const copy={...t,id:crypto.randomUUID()};
      if (matches.length) {
        renamed++;
        let n=2;
        do {copy.name=t.name+' ('+n+')'; n++;} while(items.some(i=>sameName(i,copy)));
      }
      if (copy.isDefault && items.some(i=>i.language===copy.language && i.isDefault)) {
        copy.isDefault=false;
        kept++;
      }
      items.push(copy);
    }
    return (incoming.length-skipped)+' imported, '+renamed+' renamed, '+skipped+' duplicates skipped, '+kept+' existing defaults kept.';
  }

  function createTemplates(api,editor,families,context) {
    if (!api?.storage?.local) return;
    const el=id=>document.getElementById('tpl-'+id);
    const dialog=document.getElementById('library'), open=document.getElementById('templates');
    const form=el('form'), search=el('search'), list=el('list');
    let data, editing, snapshot, busy=false, dirty=false;
    const report=message=>{el('message').textContent=message;};
    const decode=value=>validate(value===undefined?{version:1,templates:[]}:value,families);
    async function read() {
      return decode((await api.storage.local.get(key))[key]);
    }
    function accept(next) {
      data=next;
      if(dialog.open && form.hidden) render();
    }
    api.storage.onChanged.addListener((changes,area)=>{
      if(area==='local' && changes[key]) {
        try {accept(decode(changes[key].newValue));}
        catch(err){report(err.message);}
      }
    });
    const ready=read().then(accept).catch(err=>report(err.message)).finally(()=>{open.disabled=false;});
    function defaultFor(language) {
      return data?.templates.find(t=>t.language===language && t.isDefault);
    }
    function browse(message='') {
      form.hidden=true;
      el('browse').hidden=false;
      document.getElementById('library-title').textContent='Templates';
      dirty=false;
      report(message);
      render();
      search.focus();
    }
    // All panels share this origin. Re-read under the lock before every write.
    async function commit(change) {
      if(busy)return;
      busy=true;
      dialog.inert=true;
      try {
        const message=await navigator.locks.request(key,async()=>{
          const next=await read();
          const result=change(next.templates);
          const checked=validate(next,families);
          await api.storage.local.set({[key]:checked});
          accept(checked);
          return result;
        });
        el('quota').hidden=true;
        search.value='';
        browse(message);
      } catch(err) {
        report(err.message);
        if(/quota/i.test(err.message))el('quota').hidden=false;
      } finally {
        busy=false;
        dialog.inert=false;
        if(form.hidden)search.focus();
      }
    }
    el('quota').onclick=async()=>{
      try {
        if(await api.permissions.request({permissions:['unlimitedStorage']})){
          el('quota').hidden=true;
          report('Storage enabled. Retry the save or import.');
        }
      } catch(err){report(err.message);}
    };
    function locate(items,t) {
      const index=items.findIndex(i=>i.id===t.id);
      if(index<0 || JSON.stringify(items[index])!==JSON.stringify(t))
        throw Error('This template changed in another panel. Reopen it before saving.');
      return index;
    }
    function button(row,label,action,primary=false) {
      const b=document.createElement('button');
      b.textContent=label;
      b.onclick=action;
      if(primary)b.className='primary';
      row.append(b);
      return b;
    }
    function render() {
      list.replaceChildren();
      el('copy').disabled=!snapshot?.enabled;
      const terms=search.value.toLowerCase().trim().split(/\s+/);
      for(const t of data?.templates || []) {
        const label=families[t.language].label;
        const text=[t.name,t.language,label,...t.tags,t.code].join(' ').toLowerCase();
        if(!terms.every(word=>text.includes(word)))continue;
        const card=document.createElement('article'), name=document.createElement('strong');
        const meta=document.createElement('p'), row=document.createElement('div');
        name.textContent=t.name;
        meta.textContent=[label,t.isDefault?'Default':'',...t.tags].filter(Boolean).join(' · ');
        row.className='library-row';
        button(row,'Insert',()=>{
          const current=context();
          if(!current.enabled || current.scope!==snapshot.scope || current.language!==snapshot.language ||
              editor.getCode()!==snapshot.code) {
            report('The active draft changed. Reopen Templates to insert.');
            return;
          }
          dialog.close();
          editor.insert(t.code);
          editor.focus();
        },true).disabled=!snapshot?.enabled;
        button(row,'Edit',()=>edit(t));
        button(row,t.isDefault?'Clear default':'Set default',()=>commit(items=>{
          const index=locate(items,t);
          for(const i of items)if(i.language===t.language)i.isDefault=false;
          items[index].isDefault=!t.isDefault;
          return t.isDefault?'Default cleared.':'New '+label+' drafts will use '+t.name+'.';
        }));
        button(row,'Delete',()=>{
          if(confirm('Delete “'+t.name+'”'+(t.isDefault?' and clear its default':'')+'?'))
            commit(items=>{items.splice(locate(items,t),1);return 'Template deleted.';});
        });
        card.append(name,meta,row);
        list.append(card);
      }
      if(!list.childElementCount) list.textContent=search.value?'No matches.':'Create a template or save code from your editor.';
    }
    open.onclick=()=>{
      snapshot={...context(),code:editor.getCode(),selection:editor.selection()};
      search.value='';
      dialog.showModal();
      browse(data?'':'Could not load templates. Reopen the panel to retry.');
    };
    search.oninput=render;
    const discard=()=>!busy && (!dirty || confirm('Discard unsaved template changes?'));
    dialog.oncancel=e=>{if(!discard())e.preventDefault();};
    el('close').onclick=()=>{if(discard())dialog.close();};
    el('cancel').onclick=()=>{if(discard())browse();};
    for(const [id,f] of Object.entries(families))el('language').add(new Option(f.label,id));
    function edit(t,copy=false) {
      editing=t;
      dirty=false;
      report('');
      el('browse').hidden=true;
      form.hidden=false;
      document.getElementById('library-title').textContent=t?'Edit template':copy?'Save as template':'New template';
      el('source-label').hidden=!copy;
      el('source').options[1].disabled=!snapshot.selection;
      el('source').value=snapshot.selection?'selection':'file';
      el('name').value=t?.name || '';
      el('language').value=t?.language || snapshot.language;
      el('tags').value=t?.tags.join(', ') || '';
      el('code').value=copy?snapshot.selection || snapshot.code:t?.code || '';
      el('name').focus();
    }
    el('source').onchange=()=>{
      const source=el('source');
      const value=mode=>mode==='selection'?snapshot.selection:snapshot.code;
      const previous=source.value==='file'?'selection':'file';
      if(el('code').value!==value(previous) && !confirm('Replace the edited template code?')){
        source.value=previous;
        return;
      }
      el('code').value=value(source.value);
    };
    el('new').onclick=()=>edit(null);
    el('copy').onclick=()=>edit(null,true);
    form.oninput=()=>{dirty=true;};
    form.onsubmit=e=>{
      e.preventDefault();
      const language=el('language').value;
      const entry={
        id:editing?.id || crypto.randomUUID(),name:el('name').value.trim(),language,
        tags:[...new Set(el('tags').value.split(',').map(s=>s.trim()).filter(Boolean))],
        code:el('code').value,isDefault:editing?.language===language && editing.isDefault
      };
      if(!entry.name || !entry.code.trim())return report('Enter a name and code.');
      commit(items=>{
        if(items.some(i=>i.id!==entry.id && sameName(i,entry)))
          throw Error('That name already exists for this language. Choose another name.');
        if(editing)items[locate(items,editing)]=entry;
        else items.push(entry);
        return 'Template saved.';
      });
    };
    el('export').onclick=async()=>{
      try {
        const a=document.createElement('a');
        a.href=URL.createObjectURL(new Blob([JSON.stringify(await read(),null,2)],{type:'application/json'}));
        a.download='panel-lab-templates.json';
        a.click();
        setTimeout(()=>URL.revokeObjectURL(a.href),10000);
      } catch(err){report(err.message);}
    };
    el('import').onclick=()=>el('file').click();
    el('file').onchange=async()=>{
      const file=el('file').files[0];
      el('file').value='';
      if(!file)return;
      try {
        const backup=validate(JSON.parse(await file.text()),families);
        if(dialog.open && form.hidden && confirm('Import '+backup.templates.length+' templates? Conflicts are renamed, duplicates skipped and existing defaults kept. Only import trusted code.'))
          commit(items=>merge(items,backup.templates));
      } catch(err){report('Import failed. '+err.message);}
    };
    return {ready,defaultFor};
  }
  if(typeof module!=='undefined')module.exports={validate,merge,createTemplates};
  else root.createTemplates=createTemplates;
})(globalThis);
