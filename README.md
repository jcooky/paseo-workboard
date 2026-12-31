# Paseo Workboard

A shared page for each [Paseo](https://paseo.sh) workspace. See what your agents are working on, how the experiments went and which chat each result came from.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/workboard-dark.png">
  <img src="docs/images/workboard-light.png" alt="Two Workboard views with sample data. The sidebar shows an agent's current task, then the main finding with key numbers, the next step, a training curve and recent runs. The experiment list groups runs by topic with their status and outcome.">
</picture>

## What you can do

- **Follow the work.** A status line shows what each agent is doing and how many of its tasks are done.
- **See the outcome first.** Agents build pages with a shared design kit. The main finding, its state and the next step come first, and other topics stay on one line each.
- **Shape the page.** You and your agents edit the same HTML, CSS and JavaScript. Every save becomes a revision you can compare or restore, and conflicting edits are kept as drafts.
- **Keep track of experiments.** Agents record their runs by topic. Select a run to open the chat it started in.
- **Search past chats.** Find earlier questions and answers from the workspace's visible chats.
- **Watch long jobs.** A job or script can publish measurements to the page while it runs.

## Install

You need Paseo 0.22.3 or later on both the app and the daemon, npm, and a Node.js version with `node:sqlite`. We tested Node.js 24.18.

```sh
paseo plugin install github:jcooky/paseo-workboard
```

Plugins run with the daemon account's permissions, so review the code before installing it. To update later, run `paseo plugin update paseo-workboard`. [Releases](https://github.com/jcooky/paseo-workboard/releases) list what changed in each version.

## Open Workboard

- **In the Explorer, beside your chat:** press Cmd+K or Ctrl+K and choose **Open Workboard**.
- **In the sidebar:** press Cmd+K or Ctrl+K and choose **Toggle Workboard sidebar**, or go to **Settings → Sidebar → Sidebar view**.

A new board starts with an automatic summary of recent work. To replace it, ask an agent to make a page for your task or paste the [example board](examples/board.html) into **Manage board → Edit HTML**.

Agents receive the Workboard tools when their session opens, if their provider supports plugin tools. They are instructed to report progress and record experiments on their own.

## Your data

- History, experiments and measurements are stored on the daemon host in `~/.local/state/paseo-workboard/workboard.sqlite`.
- Nothing is written to your project until you or an agent exports the page. Workboard never runs Git commands.
- Old revisions keep deleted content. Do not put passwords or tokens on the board.
- Pages run in an isolated frame without network access, but their scripts can read the workspace's live measurements. Import only HTML you trust.

## Documentation

- [User guide](docs/guide.md): experiments, shared editing, long jobs, Git and limits
- [Agent guide](skills/paseo-workboard/SKILL.md): tools, formats and page design
- [Contributing](CONTRIBUTING.md): build, tests and commit rules

## Credits

Workboard grew out of [Progress 1.24.1](https://github.com/stevecastaneda/paseo-plugins/tree/2038f6dfabeac1bb7a42f63c6225ad3ed0ab4045/progress) by Steve Castaneda. [MIT license](LICENSE).
