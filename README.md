# Paseo Workboard

Workboard gives each Paseo workspace a shared HTML page. Keep the current task and one key result in the sidebar, open **Details** to review past experiments, and jump from a result to the chat that prompted it. People and agents can edit the same page while long-running jobs publish updates.

**Development build v0.1.0-r10** uses package version `0.1.0`. Development revisions, HTML revisions, experiment records and live data channels each have independent version numbers.

[Example board](examples/board.html) | [Agent guide](skills/paseo-workboard/SKILL.md) | [Contributing](CONTRIBUTING.md)

## Install

Use Paseo 0.22.3 or later on the app and daemon, npm, and a Node.js runtime with `node:sqlite`. We tested Node.js 24.18. Paseo runs installation commands and server code with the daemon account's permissions. Review the code before installing it on a trusted host.

```sh
paseo plugin install github:jcooky/paseo-workboard
paseo plugin ls paseo-workboard
```

The [manifest](paseo-plugin.json) lives at the repository root. Installation uses the lockfile and builds the offline UI libraries and CLI. To update an installation from this source, run `paseo plugin update paseo-workboard`.

<details>
<summary>Moving from an installation with the <code>:workboard</code> suffix</summary>

The old fork has been removed. The first ten Workboard commits are in this repository with new hashes. On Paseo 0.22.3, updating a plugin keeps its original source path. To change sources, check your settings and back up the [local SQLite database](#storage-and-git) first. Removing a plugin may clear its settings.

```sh
paseo plugin remove paseo-workboard
paseo plugin install github:jcooky/paseo-workboard
paseo plugin ls paseo-workboard
```

Keep the same daemon account and state directory to reuse your local board history.

</details>

## Open Workboard

- To open Workboard in **Explorer**, press Cmd+K or Ctrl+K and choose **Open Workboard** in Command Center.
- To use the **sidebar**, choose **Settings → Sidebar → Sidebar view → Workboard** or run **Toggle Workboard sidebar**.
- Supported **agent sessions** receive `workboard_*` tools when they open. Call `workboard_read` with `{"guide":true}` for the authoring guide.

The first view shows your saved HTML in a Paseo [HtmlFrame](https://paseo.sh/docs/reference/plugins.md#htmlframe). An empty board opens an automatic summary of recent work, tasks and experiments. Choose **Manage board → Automatic summary** to revisit it without changing the saved document or its revision number.

| Control      | What it opens                                                                          |
| ------------ | -------------------------------------------------------------------------------------- |
| Status line  | Task details and each agent's checklist in a dialog or a bottom sheet on small screens |
| Details      | A larger workspace tab with the full board                                             |
| Search chats | Questions and answers from visible workspace conversations, newest first               |
| Experiments  | Runs grouped by topic, stage filters, status changes and links to starting questions   |
| Manage board | HTML editing, editable regions, revision history and project files                     |

Search, experiments and revision history reuse the details tab. The back arrow returns to the previous view. On hosts without tab support, Workboard switches views in place.

### Design for the sidebar and the details tab

Both views render the same document. Each has its own scroll position and script state, and both receive the same live data. Use the view attribute to keep the sidebar short. Content hidden with CSS is still part of the document.

```html
<style id="views">
  html[data-workboard-view="summary"] .evidence { display: none }
  html[data-workboard-view="detail"] .brief-only { display: none }
</style>
<section id="result">All three trials passed.</section>
<section id="evidence" class="evidence">Each trial used the same test split.</section>
```

### Progress and chat history

The status line sits outside the HTML. Workboard follows Paseo activity, commands, approvals, errors and interruptions while open. Supported agents receive instructions to report milestones through `workboard_progress`, following the approach used by [Progress](https://github.com/stevecastaneda/paseo-plugins/blob/b8b2fb40fc928e03e8554effd120e9cab4d1eb06/progress/server/tool.ts#L218-L237).

```json
{ "phase": "step", "text": "Checking live updates in the browser", "done": 2, "total": 3 }
```

- Use `start`, `step`, `blocked` or `finish`. Keep the text to one line of up to 140 characters. Supply `done` and `total` together only for measured counts. The CLI accepts the same JSON with `paseo-workboard progress`.
- SQLite retains the latest line per agent. Progress updates need no `base`. The view checks for changes every three seconds. Each new request starts with fresh activity and task counts.
- Without an agent report, the view can still show Paseo activity and current tasks. When idle, it shows the most recent result or update if available. Finishing a response alone does not establish success.
- Percentages require a known total. The compact automatic summary features at most one experiment, prioritizing a running one. Details can show up to three additional runs. With no active task or running experiment, the summary can show a short excerpt of a recent reply. It makes no model call.

Search reads earlier pages when opened, subscribes to new messages and displays results in batches of 40. Reopening the view reads the history available from Paseo. The client builds this index in memory and excludes private reasoning, tool output, image contents, background agents and archived chats. Automatic indexing does not copy messages into SQLite, Git exports or your custom HTML.

## Track experiments

Agents with tool access can record the start and outcome of each run. Check IDs with `workboard_experiments` and pass a record like this to `workboard_experiment`.

```json
{
  "id": "baseline-01",
  "topic": "Baseline",
  "stage": "train",
  "status": "running",
  "title": "First training run",
  "note": "Saved the first checkpoint",
  "base": 0
}
```

Start with `base: 0` and reuse the run's `runs[0].version` for later updates. If a writer gets there first, reread the latest record and merge your changes. Query `workboard_experiments` with `{"id":"baseline-01"}` for the history of one run. Each page contains up to 50 records. If `more` is true, pass the last `seq` as `before`.

The **Experiments** view includes filters for training, inference, testing and other runs. The history icon opens status changes, notes and question links. **Related chats** uses keyword matches that can include examples and plans. Only an explicit record establishes a run's status.

### Link a run to its starting question

A visible agent's first tool save links the latest user question in that turn. SQLite stores the question reference locally. Another agent can update the run without changing that link. To attach a CLI-created run or correct a link, open its history and choose **Link question** or **Change question**. Concurrent edits to links use a separate `linkVersion`.

In your HTML, use only the saved experiment ID. Both examples support clicks and keyboard activation.

```html
<button data-workboard-experiment="baseline-01">Validation results</button>
<div data-workboard-experiment="baseline-01" role="button" tabindex="0">Validation results</div>
```

Selecting a linked experiment opens the original chat. If the link or chat is unavailable, Workboard opens the experiment history. Search results also open the original chat.

On web and desktop, enable **Settings → Chat → Level of detail → Chat outline** and allow at least 918 px for the chat content. [Paseo 0.22.3's navigation API](https://github.com/getpaseo/paseo/blob/v0.22.3/packages/app/src/plugins/sidebar-view/index.tsx#L185-L198) opens tabs. Workboard's experimental [web integration](client/web.ts) also tries to locate the exact question.

- A zero-height footer identifies the right host and chat. Workboard selects the [outline](https://github.com/getpaseo/paseo/blob/v0.22.3/packages/app/src/agent-stream/chat-outline/rail.web.tsx) entry matching the saved timeline position. For grouped questions it opens the relevant range first. Changes to Paseo's web markup may affect this behavior.
- With the outline hidden, scrolling requires an already rendered message with the matching ID. If the same chat appears in several panes or the target cannot be verified, Workboard leaves the reading position alone and shows a hint. Native mobile opens the chat tab only.

## Edit a shared board

Use **Manage board → Edit HTML** to replace the page, or **Editable regions** to edit an element's contents or copy a request for another agent. Use unique, static IDs and explicit closing tags. Any agent can help with any region.

Read the current revision and IDs with `workboard_read`. For a full replacement, send `html`, `base` and `reason` to `workboard_write`. An empty board starts at revision 0. Keep the UTF-8 document, inline CSS and scripts within 256 KiB. The [agent guide](skills/paseo-workboard/SKILL.md) covers Paseo theme variables and optional offline React 19 and Tailwind 4.

```html
<main>
  <section id="research">Literature review</section>
  <section id="experiment">Experiment status</section>
</main>
```

Suppose two agents read revision 1. The first updates `research` and creates revision 2. The second can still send this `workboard_patch` for the unchanged `experiment` region.

```json
{
  "base": 1,
  "target": "experiment",
  "reason": "Record trial conditions",
  "html": "<p>Three trials used the same split.</p>"
}
```

Use `workboard_patch_many` to change up to 16 disjoint elements together. This example assumes the page already has elements with IDs `plot`, `plot-css` and `plot-js`.

```json
{
  "base": 4,
  "reason": "Update the result and its presentation",
  "changes": [
    { "target": "plot", "html": "<output>Waiting</output>" },
    { "target": "plot-css", "html": "#plot output{color:var(--paseo-accent)}" },
    { "target": "plot-js", "html": "document.querySelector('#plot output').textContent='Ready'" }
  ]
}
```

### Resolve conflicts and review history

Workboard locates targets in the saved HTML source. Add missing IDs with a full edit first. Elements created by React at runtime cannot be patched directly. A batch cannot include a duplicate target or both an ancestor and its descendant. Keep selectors and script variables scoped and test the merged page, as different IDs can still interact through CSS or JavaScript.

SQLite checks the base and current revisions and writes the result in a single transaction. A full replacement requires the latest base. Changes to a target's contents or attributes, including removal or renaming, can cause a conflict. A parent edit can overlap a child edit.

1. If a change conflicts, Workboard keeps the whole proposal as a draft. Review the author, reason, diff and suggested ways to split the work.
2. Read the draft with `workboard_read` and its `draft` number. A batch draft returns its regions in `changes`, any other draft returns `html`. Read the latest document and merge both contributions. Simply increasing `base` can overwrite another editor's work.
3. Use **Revision history** or `workboard_history` for recent revisions and up to 20 conflict drafts. Pass `before` for older revisions. Compare versions with `workboard_diff`. For a truncated diff, read both originals.
4. Use `workboard_restore` to save an older page as a new revision. Existing history stays intact. Saving identical HTML creates no duplicate revision.

Each revision stores its parent, edit base, author, timestamp, reason, target and full source. Author IDs identify contributors without authenticating signatures. Use Git for branches and code review.

## Monitor long-running jobs

Publish JSON to a dedicated channel with `workboard_publish`. Subscribe in the page with `window.workboard.watch`. While open, the board checks for changes about every three seconds and fetches updated snapshots without replacing the HTML or resetting input fields.

The job, a log watcher or an agent with access to the job must supply actual measurements. Workboard does not scan arbitrary files or processes. Use `base: 0` for the first sample and the previous channel version thereafter. Stale writes are rejected. Read current or historical samples with `workboard_data`. Each workspace supports 32 channels and each JSON value can use up to 16 KiB. Samples persist, so publish at meaningful intervals.

## Storage and Git

The daemon stores local history by workspace in `~/.local/state/paseo-workboard/workboard.sqlite`. Workspaces sharing a checkout still have separate histories. Builds before r10 also had a card view. Its cards stay in the workspace metadata under `paseo-workboard.item.*`, where `inspect_workspace` can read them. **Manage board → Project files** lets you explicitly import or export two text files at the workspace root.

| File                             | Contents                                                                            |
| -------------------------------- | ----------------------------------------------------------------------------------- |
| `.paseo-workboard/board.html`    | Current HTML for review and ordinary Git diffs                                      |
| `.paseo-workboard/history.jsonl` | Optional full HTML history, author IDs, reasons and revision metadata, up to 32 MiB |

Call `workboard_project` with `{"action":"status"}` first. Pass its `token` and revision as `base` with `action: "export"` or `action: "import"`. Check again if the board or files change. Include history when exporting over an existing history file. Each file is written through a temporary file and replaced separately. Full imports check that the last revision matches the HTML.

```sh
git status --short
git add -- .paseo-workboard/board.html
# Stage history.jsonl separately only if you intend to share every revision.
git diff --cached -- .paseo-workboard
```

Review the changes before committing them with your code. The plugin runs no Git commands. A normal import creates a new revision. Use `history: true` to restore a complete archive into an empty board. If you edited just the HTML in Git, import only that file. History files from different branches do not merge automatically.

Exports exclude the chat index, experiment records, live channels and conflict drafts. They include anything written directly into the document. Review imported HTML and scripts carefully. The isolated frame can read all live channels for its workspace. It has no external network origins or host write commands. Old revisions can retain removed content. Keep secrets out of the board and its channels.

## Development

Follow [the contribution guidelines](CONTRIBUTING.md) for English text, Conventional Commits and verification. Build in a separate checkout. Plugin updates can replace files in the installed copy.

```sh
npm ci --ignore-scripts
npm run build
npm run typecheck
npm run lint
npm test
```

### Optional CLI and agent skill

Check for existing files before installing the standalone tools from a built checkout.

```sh
mkdir -p ~/.local/bin ~/.local/share/paseo-workboard ~/.agents/skills/paseo-workboard
install -m 755 dist/workboard.mjs ~/.local/share/paseo-workboard/workboard.mjs
ln -s ~/.local/share/paseo-workboard/workboard.mjs ~/.local/bin/paseo-workboard
install -m 644 skills/paseo-workboard/SKILL.md ~/.agents/skills/paseo-workboard/SKILL.md
paseo-workboard read
```

Run the CLI as the daemon user. It selects a board with `PASEO_WORKSPACE_ID`, uses `PASEO_AGENT_CWD` or the working directory for project operations, and shares the daemon's SQLite database. See the [skill](skills/paseo-workboard/SKILL.md) for usage. Update manually installed tools separately when upgrading the plugin.

## Credits

Workboard grew out of [Progress 1.24.1](https://github.com/stevecastaneda/paseo-plugins/tree/2038f6dfabeac1bb7a42f63c6225ad3ed0ab4045/progress) by Steve Castaneda. See the [MIT license](LICENSE).
