# Panel Lab architecture

Chrome loads `chromium/manifest.json`. Paths below are relative to the project root. The extension and the local Node.js server run in separate processes.

## Components

| Source | Responsibility |
| --- | --- |
| `chromium/background.js` | Registers a side panel per tab, refreshes the language cache and handles execution messages. |
| `chromium/panel.html`, `panel.js`, `panel.css`, `layout.js` | Render the workspace, follow navigation, load drafts, schedule runs and resize results. |
| `chromium/site-key.js`, `model.js` | Identify site transitions and problems. Define language families, draft keys, filenames and C++ standard options. |
| `src/editor.js`, `editor-tab.mjs`, `insertion.mjs`, `diagnostics.mjs` | Configure CodeMirror, indentation, undoable insertion and error markers. |
| `src/editor-actions.mjs` | Build CodeMirror transactions for formatting and resetting a draft. |
| `chromium/sample-content.js`, `samples.js` | Read the problem page and extract sample pairs with site-specific parsers. |
| `chromium/sample-panel.js`, `sample-panel.css` | Track case input, expected output, verdicts and summary counts. |
| `chromium/templates.js` | Manage the global library, validate backups and merge imports. |
| `chromium/options.html`, `options.js`, `judge0.js` | Configure backend profiles, request host access and implement the HTTP client. |
| `local-judge/server.cjs`, `native.cjs` | Authenticate local requests, manage jobs and run g++ and the compiled program. |

## Navigation and state

The service worker assigns `panel.html?tabId=…` to each tab. The panel reads the initial URL and listens for updates to that tab. It requests closure on a change of origin involving a recognized Google Search host.

The model normalizes the problem URL. The panel waits for template initialization before loading a draft. It uses saved text first, then the language default, then built-in boilerplate. CodeMirror gets a fresh state when a draft loads, so undo cannot cross problems. Template insertion uses a single isolated editor transaction.

Template writes use a Web Lock and reread the library before saving. Edits and deletions compare the original record with the latest copy. Storage change events update other open panels. See [Privacy](../PRIVACY.md) for the storage keys and retention details.

## Editor actions

The panel enables Beautify and Reset when a draft is editable and the editor exposes the corresponding method. The plain-text fallback lacks both methods.

- `beautifyEdit` parses the document with the active CodeMirror language. It adjusts whitespace between syntax nodes and at document boundaries. It skips strings, comments, preprocessor directives and parser errors. The C++ grammar can include a semicolon in a statement without a separate punctuation node, so the formatter also checks statement endings.
- The reset handler in `chromium/panel.js` resolves the language default, checks whether the text differs and asks for confirmation. `resetEdit` replaces the document and moves the caret to the start.

Each change uses `isolateHistory.of("full")` so one undo restores the previous text. The editor's change listener saves the draft and invalidates run results. An unchanged document creates no undo entry.

## From samples to results

1. The content script runs at document idle on matching HTTPS pages. The panel requests samples from the top frame with `panel:read-samples`. The AtCoder parser selects one language copy to avoid duplicate cases.
2. The panel checks the returned problem key and load generation. Late samples can join manually added cases. Replies from previous problems are ignored.
3. Run creates a queue. The remote backend starts one worker per queued case. Local mode starts up to four. The panel tracks a revision so stale responses cannot replace current results.
4. The service worker checks the configuration ID and compiler. The HTTP client posts Base64-encoded source and input to `/submissions?base64_encoded=true&wait=false` with a language ID and optional compiler flag.
5. The panel requests `GET /submissions/{token}` through the worker. Queued and processing states trigger another poll after about 750 ms. Submission and polling share a 30-second deadline per attempt.
6. The client decodes the response. The panel compares stdout with the expected output and updates each case. Ignoring an obsolete reply does not cancel a job already sent to the backend.

The worker caches `GET /languages` for 24 hours per configuration ID. A daily alarm and manual refresh can force a fetch. A failed refresh can return stale data for the same configuration.

## Native runner

`npm.cmd run local` starts `local-judge/server.cjs`. It uses `native.cjs` directly. The Docker and Python files in the same folder are outside this command's execution path.

The server binds to IPv4 loopback on port 2358. It checks the Host header, extension ID, Origin when present and runner token. It accepts local language ID 1001. Startup probes the compiler for supported standard flags.

Each job gets a temporary directory. The runner writes `main.cpp`, compiles with `-O2` and any validated standard flag, then pipes input to the executable. Cleanup runs in a finally block.

| Limit | Value |
| --- | --- |
| Active jobs | 4 |
| Request body | 400,000 bytes |
| Source and stdin | 128 KiB each after decoding |
| Compilation | 12 seconds |
| Program execution | 3 seconds |
| Combined stdout and stderr | 64 KiB per process |

## Build and test

Run from the project root after installing dependencies.

```powershell
npm.cmd run build
npm.cmd test
```

esbuild bundles the editor into `chromium/editor.bundle.js` as `PanelCodeMirror`. Edit the source modules and rebuild. Reload the extension after changes.

Run `node tests/editor-actions-test.mjs` to check whitespace cleanup, repeated formatting, reset and undo. The full suite also tests reset confirmation in `tests/panel-test.cjs`.

npm runs the local HTTP and process tests through `posttest`. The local suite mocks the compiler. Run `npm.cmd run test:local` to repeat that suite alone.
