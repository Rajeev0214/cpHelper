// Case data belongs to this panel instance and is never stored with source drafts.
function normalizeOutput(text) {
  return (text ?? '').replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').replace(/\n+$/, '');
}

function isSegfault(result) {
  const id=result?.status?.id;
  if (id===7) return true;
  if (!(id>=8 && id<=12)) return false;
  // Older Windows runners only report the process exit code.
  return /^Exit code\s+(?:3221225477|-1073741819|0xc0000005)\s*$/i.test(result.message)
    || /\b(?:SIGSEGV|segmentation fault)\b/i.test([result.status.description,result.message].join(' '))
    || /^(?:Segmentation fault(?: \(core dumped\))?|.*AddressSanitizer: SEGV\b.*)$/im.test(result.stderr);
}

function caseVerdict(result, item) {
  const {id, description} = result.status;
  if (id === 3) {
    if (!item.output.trim()) return 'Output only';
    return normalizeOutput(result.stdout) === normalizeOutput(item.output) ? 'Passed' : 'Failed';
  }
  if (id === 4) return 'Failed';
  if (id === 5) return 'Time Limit Exceeded';
  if (id === 6) return 'Compilation Error';
  if (isSegfault(result)) return 'Segmentation fault (invalid memory access)';
  if (id >= 7 && id <= 12) return description || 'Runtime Error';
  return description || 'Execution failed';
}

function verdictCode(item) {
  if (!item.verdict) return '';
  if (item.verdict === 'Passed') return 'AC';
  if (item.verdict === 'Failed') return 'WA';
  const id = item.result?.status.id;
  if (isSegfault(item.result)) return 'SIGSEGV';
  if (id >= 7 && id <= 12) return 'RE';
  return ({5:'TLE', 6:'CE', 13:'IE', 14:'EFE', 15:'OLE'})[id] || 'ERR';
}


function createCasePanel() {
  let samples = [], emptyRun = {input:'',output:''}, active = emptyRun;
  let generation = 0, reading = false, loaded = false;
  const input = $('stdin'), expected = $('expected'), tabs = $('case-tabs');
  const add = $('add-case'), remove = $('delete-case');
  const runnable = item => item.input.trim() || item.output.trim();

  function renderTabs() {
    tabs.replaceChildren();
    add.disabled = running || !enabled;
    remove.hidden = !active.added;
    remove.disabled = running;
    let selected;
    samples.forEach((item,index) => {
      const button = document.createElement('button');
      button.type = 'button';
      const code = verdictCode(item);
      const label = !code ? (item.waiting ? 'Queued' : '') :
        code === 'AC' ? 'Passed' : (item.output.trim() ? 'Failed ' : '') + code;
      button.textContent = 'Case ' + (index+1) + (label ? ' · ' + label : '');
      if (code) {
        button.title = code === 'WA' ? 'Wrong answer' : item.verdict;
        button.setAttribute('aria-label', button.textContent + ', ' + button.title);
      }
      button.className = !code ? '' : code === 'AC' ? 'passed' : 'failed';
      button.setAttribute('aria-pressed', String(active === item));
      button.disabled = running;
      button.onclick = () => {
        if (running) return;
        select(item);
        tabs.children[index]?.focus?.();
      };
      tabs.appendChild(button);
      if (item === active) selected = button;
    });
    selected?.scrollIntoView?.({block:'nearest',inline:'nearest'});
    const graded = samples.filter(item => item.output.trim());
    const done = graded.filter(item => item.verdict).length;
    const passed = graded.filter(item => item.verdict === 'Passed').length;
    $('case-summary').textContent = done ? passed + '/' + graded.length + ' passed' +
      (done < graded.length ? ' · ' + done + ' checked' : '') : '';
  }

  function select(item) {
    active = item;
    $('case-fields').hidden = item === emptyRun;
    input.value = item.input;
    expected.value = item.output;
    $('case-content').scrollTop = 0;
    renderTabs();
    showCase(item);
  }

  add.onclick = () => {
    if (!enabled || running) return;
    const item = {added:true,input:'',output:''};
    samples.push(item);
    $('sample-note').textContent = '';
    select(item);
    input.focus?.();
  };
  remove.onclick = () => {
    if (!active.added || running) return;
    const i = samples.indexOf(active);
    samples.splice(i,1);
    if (!samples.length) emptyRun = {input:'',output:''};
    select(samples[i] || samples[i-1] || emptyRun);
  };

  function reset() {
    generation++;
    samples = [];
    emptyRun = {input:'',output:''};
    loaded = reading = false;
    $('sample-note').textContent = '';
    select(emptyRun);
  }

  async function load(key) {
    if (reading || loaded || !key || !api.tabs.sendMessage) return;
    const ticket = generation;
    reading = true;
    $('sample-note').textContent = 'Reading samples…';
    let connected = false;
    for (const delay of [0, 200, 500, 1000, 2000, 3000]) {
      if (delay) await new Promise(resolve => setTimeout(resolve, delay));
      if (ticket !== generation) return;
      let reply;
      try {
        reply = await api.tabs.sendMessage(tabId, {type:'panel:read-samples'}, {frameId:0});
      } catch {
        continue; // The document may still be loading.
      }
      if (ticket !== generation || scope?.key !== key) return;
      if (problemScope(reply?.url)?.key !== key || !Array.isArray(reply.samples)) continue;
      connected = true;
      const found = reply.samples.filter(s => typeof s?.input === 'string' && typeof s.output === 'string')
        .map(({input,output}, i) => ({name:'Case ' + (i+1), input, output}));
      if (!found.length) continue;
      reading = false;
      loaded = true;
      samples = [...found, ...samples];
      $('sample-note').textContent = '';
      $('results').open = true;
      if (active === emptyRun) select(samples[0]);
      else renderTabs();
      updateRunButton();
      return;
    }
    if (ticket !== generation) return;
    reading = false;
    $('sample-note').textContent = samples.length ? '' : connected ? 'No samples found' : 'No samples found. Refresh the problem page to reconnect Panel Lab.';
  }

  input.oninput = expected.oninput = () => {
    if (active === emptyRun) return;
    active.input = input.value;
    active.output = expected.value;
    invalidateRun(active);
  };
  return {
    reset, load, select, renderTabs,
    get active() { return active; },
    get samples() { return samples; },
    queue() { return samples.length ? samples.filter(runnable) : [emptyRun]; },
    clear(items = [...samples, emptyRun]) {
      for (const item of items) {
        delete item.waiting;
        delete item.verdict;
        delete item.result;
        delete item.error;
        delete item.compilerLabel;
      }
      renderTabs();
    }
  };
}
