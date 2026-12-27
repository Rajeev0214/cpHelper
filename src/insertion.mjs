import {isolateHistory} from "@codemirror/commands";

export function insertion(state, code) {
  const from = state.selection.main.head;
  const insert = state.toText(code);
  return {
    changes: {from, insert},
    selection: {anchor: from + insert.length},
    annotations: isolateHistory.of("full"),
    scrollIntoView: true
  };
}
