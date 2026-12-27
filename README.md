# Panel Lab

Panel Lab opens a Chrome side panel beside a Codeforces, AtCoder or CSES problem. Write code, edit sample cases and run them through Judge0 or a local C++ compiler. The panel compares the results with the expected output.

## Features

- Keep separate drafts for each problem and language.
- [Beautify or reset the current draft](docs/USAGE.md#beautify-or-reset-a-draft). Undo either change with Ctrl+Z.
- Edit C, C++, Java, Python and JavaScript with CodeMirror. Choose from the compiler versions your backend reports.
- Run sample and custom cases together. Inspect output, errors and timings by case.
- Search shared templates, save selected code, choose language defaults and back up templates as JSON.
- Download source files, switch themes, zoom the panel and resize the results area.

## Screenshots

- [Screenshot placeholder] Editor beside a problem with the Beautify and Reset icons below the code and sample results open.
- [Screenshot placeholder] Templates with a language default and search results.

## Windows installation

Install Chrome 141 or later and Node.js with npm. Open PowerShell in the folder containing `package.json`. Build the editor before loading the extension.

```powershell
node --version
npm.cmd --version
npm.cmd ci
npm.cmd run build
```

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked**. Select the **chromium** folder containing `manifest.json`.
3. Open a supported problem. Refresh it if it was open during installation.
4. Click **Panel Lab** in Chrome's extensions menu. Open **Settings** in the panel and choose one backend below.

### Local C++ runner

**Only run code you trust.** The runner has no sandbox. Programs can read and change files and use the network with your Windows account permissions.

1. Install g++ for Windows. For example, install MSYS2 and run `pacman -S --needed mingw-w64-ucrt-x86_64-gcc` in its UCRT64 terminal. Add the compiler's bin folder to your user PATH. The default UCRT64 location is `C:\msys64\ucrt64\bin`.
2. Open a new PowerShell window in the project folder. In **Settings**, select **Local runner (advanced)**. Copy the extension ID from the displayed command or from `chrome://extensions`.
3. Run these commands. Paste just the ID at the prompt.

```powershell
g++ --version
$extensionId = Read-Host "Panel Lab extension ID"
npm.cmd run local -- $extensionId
```

4. Wait for the runner to listen on `http://127.0.0.1:2358`. Leave that window open. In a second PowerShell window, open the generated token file.

```powershell
notepad.exe "$HOME\.panel-lab-token"
```

5. Paste the 64-character token into **API token**. Click **Test connection** and allow access to the local host. Click **Save and fetch languages**.
6. Start the runner again when you need it. Press Ctrl+C in its terminal to stop it.


### Judge0

1. Select **Judge0 (your own key)**. Enter the server's API base URL without an endpoint such as `/languages`. Remote servers require HTTPS.
2. Choose **None (public API)**, **X-Auth-Token**, **Bearer** or **RapidAPI** to match the server. Enter the credential if required. The RapidAPI host comes from the URL.
3. Click **Test connection** and approve the host request. This checks `GET /about` without saving settings.
4. Click **Save and fetch languages**. Approve the host again if prompted. Select a compiler in the panel and run a sample to check execution.

## Known limitations

- Run checks the cases in the panel. It does not submit solutions to the contest site or run hidden tests.
- Sample extraction depends on the page layout. Edited cases and results last only for the current panel and problem.
- Local execution supports C++ only. It does not enforce a memory limit or report memory use.
- Judge0 servers can restrict languages, compiler flags and request rates.
- The template quota prompt requests `unlimitedStorage`, but the current manifest does not declare that optional permission. Export a backup and free space if a save exceeds the quota.

## Tech stack

The manifest and npm package have separate versions. Dependency ranges below come from `package.json`.

| Component | Version |
| --- | --- |
| Panel Lab extension | 5.1.0, Manifest V3, minimum Chrome 141 |
| npm package `panel-lab` | 5.0.0 |
| `codemirror` | ^6.0.1 |
| `@codemirror/state`, `view`, `lang-cpp`, `lang-java`, `lang-python`, `lang-javascript`, `theme-one-dark` | ^6.0.0 each |
| `@codemirror/commands` | ^6.11.2 |
| `@codemirror/lint` | ^6.9.8 |
| `@codemirror/language` | ^6.13.1 |
| esbuild | ^0.25.0 |

The panel uses HTML, CSS and JavaScript. The native runner uses Node.js and g++. The project does not pin versions for either.

[Usage](docs/USAGE.md) · [Architecture](docs/ARCHITECTURE.md) · [Privacy](PRIVACY.md)

Panel Lab is not affiliated with Codeforces, AtCoder or CSES.
