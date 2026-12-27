# Panel Lab · Technology stack

Panel Lab v5.0.8 is a Chrome extension for writing and testing competitive programming solutions alongside Codeforces, AtCoder and CSES problems. It runs code through a user-configured Judge0 server or an optional local C++ runner.

## Components

| Layer | Technology | Responsibility |
| --- | --- | --- |
| Browser integration | Chrome 141+, Manifest V3, Side Panel API, Tabs API | Open and close the panel per tab and track problem navigation |
| Interface | HTML, CSS Flexbox, vanilla JavaScript | Resizable editor and case column, theme, zoom and downloads |
| Editor | CodeMirror 6, One Dark, language packages | Syntax highlighting, indentation and keyboard editing for C, C++, Java, Python and JavaScript |
| Sample extraction | Chrome content scripts, DOM selectors, extension messaging | Read multiline samples using a parser for each site and avoid duplicate AtCoder translations |
| Background work | Extension service worker, Fetch API, Chrome Alarms | Validate requests, contact the selected backend and refresh the compiler list daily |
| Execution protocol | Judge0-compatible HTTP API, JSON, UTF-8 and Base64 | Submit source and input, then poll by token for output, diagnostics and resource usage |
| Local execution | Node.js HTTP server, child processes, g++ | Compile and run C++ in separate temporary folders with time and output limits |
| Persistence | Extension localStorage and chrome.storage.local | Keep drafts and preferences on the device, alongside backend profiles and cached languages |
| Build and tests | npm, esbuild, Node.js assertions and mocks, HTML fixtures | Bundle CodeMirror locally and verify panel behavior, backend requests and sample parsing |

## What happens when you press Run

```mermaid
flowchart TD
    A["Problem page"] --> B["Site parser"]
    B --> C["Side panel"]
    D["CodeMirror draft"] --> C
    C --> E["Service worker"]
    E -->|Remote| F["Judge0"]
    E -->|Local| G["Node.js and g++"]
    F --> H["Poll by submission token"]
    G --> H
    H --> I["Show output and compare samples"]
```

Selecting a sample runs the entire sample set. The panel associates each reply with its case even when jobs finish out of order. Local mode allows up to four simultaneous jobs and queues excess cases. Selecting **+** runs only the custom input, without an expected-output verdict.

The panel ignores trailing spaces, tabs at line ends and final newlines. It preserves leading and internal whitespace. A matching sample does not guarantee acceptance by the contest judge.

## Data and execution boundaries

- **Drafts** use a normalized problem URL and language as the storage key. Theme, zoom, split width and compiler choices also use extension localStorage.
- **Backend profiles** and cached languages use chrome.storage.local. Credentials stay in extension storage on the device and are sent to the configured backend for authentication. This storage is not an encrypted vault.
- **Remote mode** sends source code and input to the user's configured Judge0 endpoint. Available compilers depend on that server.
- **Local mode** binds to 127.0.0.1 on port 2358 and checks the extension identity, origin when supplied, and secret token. **There is no sandbox.** Only run trusted C++ code. Docker and a separate database are unnecessary for this setup.

## Source map

| Task | Start here |
| --- | --- |
| Browser permissions and tab behavior | [Manifest](chromium/manifest.json) and [service worker](chromium/background.js) |
| Editing and draft storage | [Editor](src/editor.js), [panel](chromium/panel.js) and [problem model](chromium/model.js) |
| Parsing and verdicts | [Site parsers](chromium/samples.js) and [case panel](chromium/sample-panel.js) |
| Backend configuration and requests | [Settings](chromium/options.js) and [API client](chromium/judge0.js) |
| Local compilation | [Local server](local-judge/server.cjs) and [native runner](local-judge/native.cjs) |

See the [README](README.md) for installation and testing. Run `npm run build` after editing the CodeMirror source, `npm test` for automated checks and [samples.html](tests/samples.html) in Chrome for browser parser checks.
