Workboard shows a shared, agent-authored HTML document in the sidebar or Explorer. Humans and agents can edit the whole page or the contents of a static element ID. Saves create local revisions. Overlapping changes return a diff and a recoverable draft. Separate JSON channels update a running job display without changing the HTML.

Use Paseo 0.22.3 or later, npm and a Node.js runtime with node:sqlite. The installation builds offline React and Tailwind assets. The plugin attaches tools to supported agent sessions. Open Workboard in Command Center or select it under Settings → Sidebar.

The server stores HTML history, drafts and samples in SQLite under the daemon user's local state directory. Reviewed HTML runs in an isolated frame with no external network origins. Project import and export read and write .paseo-workboard/board.html and optionally history.jsonl. History includes authors and prior content. Export does not stage, commit or push files.
