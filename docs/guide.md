# Workboard user guide

This guide covers what you do in the Workboard interface and from a terminal. For the tools agents use, see the [agent guide](../skills/paseo-workboard/SKILL.md).

- [Find your way around](#find-your-way-around)
- [Track experiments](#track-experiments)
- [Edit the page together](#edit-the-page-together)
- [Watch a long job](#watch-a-long-job)
- [Keep a copy in Git](#keep-a-copy-in-git)
- [Install the command-line tool](#install-the-command-line-tool)
- [Limits](#limits)
- [Move from an older installation](#move-from-an-older-installation)

## Find your way around

| Control | What it opens |
| --- | --- |
| Status line | Tasks for each agent |
| **Details** | The full page in a larger tab |
| Search chats | Questions and answers, newest first |
| Experiments | Runs grouped by topic, with filters for training, inference, testing and other work |
| Manage board | HTML editor, editable regions, revision history, project files and the automatic summary |

Search, experiments and revision history share the details tab. The back arrow returns to where you came from.

### Status line

The status line follows each agent's activity, approvals, errors and task list while Workboard is open. An agent can also describe its current step. The bar appears only when the number of tasks is known, and a new question starts from zero. When no agent is working, the line shows the last update. A finished reply does not mean that the task succeeded.

### Automatic summary

A board without a saved page shows current tasks, recent experiments and short excerpts from recent replies. It does not call a model. Choose **Manage board → Automatic summary** to see it again later.

### Chat search

Search covers the visible chats of the workspace. It leaves out background agents, archived chats, reasoning, tool output and image contents. The index is built in the app each time you open Workboard and is never saved or added to your page.

## Track experiments

Agents record a run when it starts and when its outcome is known. Select a run to open its chat, or the history icon to see every status change and note.

**Related chats** lists conversations that mention an experiment. These are keyword matches and can include plans and examples. Only a recorded run has a status.

### Link a run to its question

A run is linked to the question that started it when a visible agent records it for the first time. Runs recorded from the command line have no link. To add or correct one, open the run's history and choose **Link question** or **Change question**.

Paseo opens the right chat on every platform. On web and desktop, Workboard also tries to scroll to the question. This works best when:

- **Settings → Chat → Level of detail → Chat outline** is on.
- The chat is at least 918 px wide.
- The chat is open in one pane only.

If Workboard cannot confirm the question, it leaves your reading position alone and shows a hint. The jump relies on Paseo 0.22.3's page structure, so a Paseo update can affect it.

## Edit the page together

Choose **Manage board → Edit HTML** to change the whole page. Choose **Editable regions** to change one element, or to copy a request that asks an agent to work on it. A region is any element with its own `id` and a closing tag. IDs divide the work but do not restrict who can edit.

Edits to different regions are merged. If someone changes the region you are editing, or saves any change while you edit the whole page, Workboard keeps your version as a draft and shows what changed. Choose **Keep draft and open latest**, then add your changes to the current page.

Different regions can still affect each other through shared CSS selectors or script variables. Check the page after a merge.

**Manage board → Revision history** lists earlier versions and conflict drafts. Restoring a version saves it as a new revision, so nothing is lost. The author shown for a revision is a label, not a verified signature.

### Page design

Workboard includes a design kit, so pages share the same type, spacing, state marks and tables in every Paseo theme. The current topic comes first with its state, its main finding and the next step. Other topics are single lines that open when you select them. The sidebar and the details tab show the same page, and the sidebar leaves out supporting material.

Select a run or topic to expand it. **Open chat** inside a run takes you to the conversation it came from.

Agents use the kit for new pages. An older page keeps its look until an agent updates it. To change it now, ask an agent to move the board to the design kit. If you want your own layout, tell the agent to keep it. The agent guide lists [the parts and rules](../skills/paseo-workboard/SKILL.md#design).

## Watch a long job

A page can show measurements that a job publishes while it runs. Workboard does not look for jobs or read log files, so the job, a script or an agent has to send the values.

The [example board](../examples/board.html) draws a chart from a channel named `train`. With the [command-line tool](#install-the-command-line-tool) installed, this sends it a first reading:

```sh
paseo-workboard publish '{"channel":"train","base":0,"json":"{\"step\":640,\"total\":1000,\"loss\":[1.9,0.66,0.43]}"}'
```

The reply contains the channel's new `version`. Use it as `base` for the next reading. An open board picks up new values about every three seconds without reloading the page. Every reading is kept, so publish at useful intervals. Use a separate channel for each job.

## Keep a copy in Git

Choose **Manage board → Project files** to save the page to your project or load it back.

| File | Contents |
| --- | --- |
| `.paseo-workboard/board.html` | The current page |
| `.paseo-workboard/history.jsonl` | Optional. Every revision with its author and reason, including content you have since deleted |

Exports leave out chats, experiments, measurements and conflict drafts. Review the files before you commit them:

```sh
git add -- .paseo-workboard/board.html
git diff --cached -- .paseo-workboard
```

Importing a page adds a new revision. The full history can only be imported into an empty board, and its last revision must match `board.html`. If you edited `board.html` in Git, import the page alone. History files from different branches cannot be merged.

Workspaces that share a checkout still have separate boards.

## Install the command-line tool

The command-line tool lets scripts and jobs on the daemon host update a board. Build it from a [checkout](../CONTRIBUTING.md#build-and-check), then copy it together with the agent guide. Check for existing files first.

```sh
mkdir -p ~/.local/bin ~/.local/share/paseo-workboard ~/.agents/skills/paseo-workboard
install -m 755 dist/workboard.mjs ~/.local/share/paseo-workboard/workboard.mjs
ln -s ~/.local/share/paseo-workboard/workboard.mjs ~/.local/bin/paseo-workboard
install -m 644 skills/paseo-workboard/SKILL.md ~/.agents/skills/paseo-workboard/SKILL.md
```

Run it as the daemon's user. In an agent's terminal, `paseo-workboard read` shows the current page. Elsewhere, set `PASEO_WORKSPACE_ID` first. Plugin updates do not update these copies, so build and copy both files again after an update. Otherwise agents may follow outdated instructions.

## Limits

| Item | Limit |
| --- | --- |
| Page, including CSS and scripts | 256 KiB |
| Regions in one batch edit | 16 |
| Channels in a workspace | 32 |
| One reading | 16 KiB |
| Exported history | 32 MiB |

## Move from an older installation

**Installed with the `:workboard` suffix.** That source no longer exists, and Paseo 0.22.3 keeps the original source when it updates a plugin. Note your settings, back up `~/.local/state/paseo-workboard/workboard.sqlite`, then reinstall:

```sh
paseo plugin remove paseo-workboard
paseo plugin install github:jcooky/paseo-workboard
```

Your boards reappear if you keep the same daemon account.

**Used the card view.** Development builds before 0.1.0 had cards for notes and tasks. They are no longer shown, but they stay in the workspace metadata under `paseo-workboard.item.*`. An agent can read them with Paseo's `inspect_workspace` tool.
