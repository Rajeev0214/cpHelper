# Panel Lab privacy

## What the extension reads

Panel Lab reads the active panel's tab URL to identify the problem and restore its draft. Content scripts read sample inputs and outputs from matching Codeforces, AtCoder and CSES pages. They return the page URL and samples to the panel.

## What stays on the device

Beautify and Reset run in the browser. Neither action sends code to a server. Changes update the current local draft. Undo history stays in the open editor and clears when another draft loads.

| Location | Data |
| --- | --- |
| Extension `localStorage` | Source drafts keyed by problem URL and language, language choices, compiler and C++ standard preferences, theme, zoom and results height |
| `chrome.storage.local` under `panelTemplates` | Shared template names, languages, tags, code, IDs and default flags |
| `chrome.storage.local` under `judge0Config` and `backendProfiles` | Active settings and saved profiles, including server addresses and credentials |
| `chrome.storage.local` under `judge0Languages` | Compiler list, configuration ID and fetch time |
| Panel memory | Editable cases, expected outputs, results and pending retry data |
| Windows home folder | The runner token in `.panel-lab-token` |

The extension does not encrypt stored credentials or use Chrome sync storage. Switching backends can leave credentials for both profiles saved. A masked input field only hides the value on screen.

## What leaves the panel

**Judge0.** Testing a connection sends an authenticated request if the selected profile has credentials. Saving settings, opening the panel with an expired cache, refreshing compilers and the daily alarm can request the language list. These requests do not include source code.

Running a case sends the current source, standard input, language ID and any selected compiler flag to the configured server. This includes template text you have inserted. The server receives the configured authentication headers. The panel uses a job token to retrieve results. Source and input use Base64 encoding. Remote connections require HTTPS.

Expected output is compared in the panel. The submission body excludes the problem URL, expected output and template library. The server operator controls retention of remote submissions. Clearing browser data does not delete the operator's copies.

**Local runner.** Execution requests go to `127.0.0.1:2358` with the extension ID and local token. The runner writes source and the executable to a temporary directory and attempts to remove it after each job. It keeps up to 64 job records in memory. Completed records expire after ten minutes and may be evicted sooner. Stopping the process clears the in-memory records.

Local programs run with your account permissions. They can access files and the network independently of the extension. Review code before running it.

## Permissions

| Permission | Use |
| --- | --- |
| `sidePanel` | Open a separate coding panel for each tab |
| `tabs` | Read tab URLs and respond to navigation |
| `storage` | Save settings, compiler data and templates |
| `alarms` | Schedule compiler list refreshes |
| Optional HTTP and HTTPS host access | Contact the selected API host for testing, configuration and execution |

The options page requests access for the selected scheme and hostname across all paths. It attempts to remove temporary grants after a test and old host grants when changing servers.

## Managing copies

Delete individual templates in **Templates**. Downloaded solutions and exported JSON files remain wherever you saved them. Template backups contain readable code. Keep them private.

To remove extension data, back up any work you need and remove the extension from Chrome. Remove downloaded copies separately. To replace a local token, stop the runner, delete the home-folder token file and restart the runner. Save the new token in Settings. Revoke exposed remote credentials with the API provider.
