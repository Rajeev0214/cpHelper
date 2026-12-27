# Using Panel Lab

Follow the [Windows installation and backend setup](../README.md#windows-installation) first.

## Open a problem

Click the extension icon on a problem page. Check the problem label before typing. These are examples of supported paths.

| Site | Example path |
| --- | --- |
| Codeforces | `/contest/123/problem/A` or `/problemset/problem/123/A` |
| AtCoder | `/contests/abc100/tasks/abc100_a` |
| CSES | `/problemset/task/1068/` |

The two Codeforces links above share a draft. The panel also recognizes gym, group, EDU practice and named problem set paths. On unrelated pages the editor is disabled.

Choose a language and compiler. Local mode fixes the language to C++. Where available, the C++ standard selector sends a compiler flag. Use **Refresh compilers** after changing the compiler installation.

## Write and save code

Edits save locally as you type. Switching languages restores that language's draft. An empty saved draft stays empty. Check the save status before closing the panel. Use **Download code** for a separate file. For example, C++ on AtCoder task `abc100_a` downloads as `abc_100_a.cpp`. Java always uses `Main.java`.

| Control | Action |
| --- | --- |
| Tab | Insert four spaces at the caret or indent selected lines |
| Backspace | Remove a four-space soft tab when applicable |
| Ctrl+plus, Ctrl+minus, Ctrl+0 | Change panel zoom from 70% to 200% or reset to 100% |
| Sun or moon | Change the theme |
| Divider above open results | Drag to resize or focus it and use the arrow keys, Home or End |

## Beautify or reset a draft

Both icons sit below the editor, to the left of the character count. Hover over an icon to see its name.

**Beautify code** (lines with a sparkle) formats the whole draft, even when text is selected. It cleans up extra spaces, trailing whitespace and repeated blank lines where it recognizes the syntax. It uses four spaces per brace level in supported blocks and keeps Python's existing indentation.

For example, this C++ code

```cpp
int    main   (   ) { puts   ( "a    b" )   ; }
```

becomes

```cpp
int main() {
    puts("a    b");
}
```

Spacing inside strings and comments stays intact. Macros and incomplete code may keep their original spacing.

**Reset editor** (circular arrow) restores the current language's default template or its built-in starter. Check the target in the confirmation prompt before accepting. If the draft already matches, the editor just regains focus.

Both actions save changes to the current draft and clear previous run results. Your test inputs and expected outputs stay in place. Press **Ctrl+Z** to undo the last change before switching problems, changing languages or closing the panel.

## Run cases

1. Open **Input & results**. Samples appear as numbered tabs. If none appear, refresh the problem page or click **+** to add a case.
2. Edit **Input** and **Expected output**. Leave the expected output blank to inspect output without grading it. **Delete** removes a case you added.
3. Click **Run**. This runs all nonempty cases, even when only one tab is selected. With no case tabs, Run uses empty standard input. If all existing tabs are blank, enter input or expected output first.
4. Select a case after the run to see its output and diagnostics. Use **Go to error** when a compiler location is available.

The pass count includes cases with expected output. Comparison normalizes line endings and ignores trailing spaces, tabs and final newlines. Leading spaces and differences inside a line count. There is no numeric tolerance or special checker.

A wrong answer means the output differs. CE indicates a compiler error. TLE indicates a time limit. RE indicates a runtime error. SIGSEGV indicates invalid memory access. Editing code clears previous results. Editing one case clears its result.

## Reuse code

Open **Templates** in the toolbar. Choose **New** to write code or **Save as template** to copy from the editor. A selection is used first if present. Switch **Save from** to **Whole file** to capture everything.

- Enter a name, language, comma-separated tags and code. Names must be unique within a language, ignoring case.
- Search by name, language, tags or code. Use **Edit** to rename or change an entry. **Delete** asks for confirmation.
- **Insert** adds text at the active end of the selection. It preserves selected text. Press Ctrl+Z to undo the insertion.
- **Set default** supplies the starting code for new drafts in that language. **Clear default** restores the built-in starter for future drafts. Changing a template's language clears its previous default status.

**Export JSON** downloads `panel-lab-templates.json`. It contains templates and default flags only. **Import JSON** asks for confirmation. It skips matching names in the same language when code and tags also match. Other name conflicts get numbered copies. Existing defaults take priority. Review imported code before running it.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Plain-text editor warning | Run `npm.cmd run build` in the project root. Reload the extension and refresh the problem page. |
| No compilers | Check the selected backend, server address and host permission. Test the connection, then save and fetch languages. |
| Local connection fails | Check the runner terminal, port 2358, extension ID and token. Restart the runner after changing PATH. |
| Judge server unavailable | Open **Raw error details**. When **Retry** becomes available, read its note. A known job is polled again. Without a job ID, retry resends the case and may duplicate a request. |
