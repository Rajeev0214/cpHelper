import {StateEffect, StateField} from '@codemirror/state';
import {Decoration, EditorView} from '@codemirror/view';
import {setDiagnostics} from '@codemirror/lint';

// Only map references to the submitted file, never headers or runtime modules.
export function sourceErrors(doc, result) {
  const errors = [], seen = new Set();
  const compile = result?.status?.id === 6;
  const runtime = result?.status?.id >= 7 && result.status.id <= 12;
  if (!compile && !runtime) return errors;
  const lines = [compile ? result.compile_output : '', result.stderr, result.message]
    .filter(Boolean).join('\n').replace(/\x1b\[[0-9;]*m/g, '').split(/\r?\n/);
  const diagnostic = lines.find(s => /^\w*(?:Error|Exception):/.test(s.trim()));
  for (let i=0; i<lines.length && errors.length<60; i++) {
    const text = lines[i].trim();
    const gcc = text.match(/^(?:.*[\\/])?(?:main|solution|source|prog|submission)\.(?:c|cc|cpp|cxx|java):(\d+)(?::(\d+))?:\s*(?:fatal )?(?:runtime )?error:\s*(.+)$/i);
    const frame = text.match(/^File "(?:.*[\\/])?(?:main|solution|source|submission)\.py", line (\d+)/i)
      || text.match(/(?:^|[\\/(])(?:main|solution|source|submission)\.(?:js|mjs|java):(\d+)(?::(\d+))?\)?$/i);
    const nativeFrame = runtime && text.match(/(?:^|[\\/(\s])(?:main|solution|source|prog|submission)\.(?:c|cc|cpp|cxx):(\d+)(?::(\d+))?(?:\)|\s|$)/i);
    const match = gcc || frame || nativeFrame;
    if (!match) continue;
    const number = Number(match[1]);
    if (number < 1 || number > doc.lines) continue;
    const line = doc.line(number);
    const message = gcc?.[3] || (nativeFrame && result.status.id===7 ? "Segmentation fault" : null) || diagnostic?.trim() || lines[0] || result.status.description;
    const key = number + ':' + message;
    if (seen.has(key)) continue;
    seen.add(key);
    const offset = Number(match[2]) - 1;
    const start = offset >= 0 && offset < line.length ? offset : line.text.search(/\S|$/);
    const token = line.text.slice(start).match(/^[\w$]+|^./u)?.[0];
    const from = line.from + start;
    const to = match[2] && token ? from + token.length : line.to;
    errors.push({from, to, message, severity:'error', source:'Line '+number});
  }
  return errors;
}

const markLines = StateEffect.define();
const redLine = Decoration.line({class:'cm-source-error'});
export const errorLines = StateField.define({
  create: () => Decoration.none,
  update(value, tr) {
    if (tr.docChanged) return Decoration.none;
    for (const effect of tr.effects) if (effect.is(markLines)) {
      return Decoration.set(effect.value.map(pos => redLine.range(pos)), true);
    }
    return value;
  },
  provide: field => EditorView.decorations.from(field)
});

export function errorTransaction(state, errors) {
  const starts = new Set(errors.map(e => state.doc.lineAt(e.from).from));
  return [setDiagnostics(state, errors), {effects:markLines.of([...starts])}];
}
