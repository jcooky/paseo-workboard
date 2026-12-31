# Legacy cards

The original card view keeps chat bookmarks, research, tasks and notes together. For the current HTML board, installation and storage model, see the [Workboard guide](README.md).

<img src="example.png" width="320" alt="Model replication board with two chats, a baseline in review, two of three tasks complete, an agent plan and a meeting note">

This browser preview uses sample data. Workboard adapts the progress calculation and bar from [Progress 1.24.1](https://github.com/stevecastaneda/paseo-plugins/tree/2038f6dfabeac1bb7a42f63c6225ad3ed0ab4045/progress).

## Open the card view

[Install Workboard](README.md#install) and choose **Manage board → Chats and legacy board**.

- Use **Open Workboard** in Command Center to open the right-hand Explorer panel and keep your sidebar. The panel follows the current workspace.
- To use the left sidebar, choose **Settings → Sidebar → Sidebar view → Workboard** or run **Toggle Workboard sidebar**. Select the workspace name at the top to switch workspaces. Installing the plugin leaves the current view selection unchanged.

## Use cards and tasks

| Section | How to use it |
| --- | --- |
| Chat history | Select a title to open the original chat. With four or more chats, search by title or provider. Use the bookmark to save a linked research card. |
| Research | Select **+** to add a title, notes and a source URL. Select a card's stage to cycle through Inbox, Review and Done. Select a stage count to filter the list. |
| Tasks | Check items to update the percentage of completed tasks. |
| Agent plan | Select a chat to see its latest task list from the last page of up to 200 timeline entries, followed by live updates. The sidebar prefers the active chat and the panel defaults to the most recently active chat. Some agents publish no plan. |
| Notes | Save a note or a link for later. |

Use **Customize board** to rename, reorder, show or hide sections. Add multiple Research, Tasks or Notes sections and remove empty custom sections. Select a section heading to collapse it temporarily. Select a card or task title to edit or delete it.

## Data and access

The chat list includes active conversations available in the current workspace and excludes background agents. Paseo opens the chat itself. Bookmarks store the saved title and agent ID. Archived or otherwise unavailable chats may no longer open.

Cards and layout settings use workspace metadata. Anyone with access to the workspace, including tools, may read it. Keep secrets out of these fields. Removing the plugin leaves the metadata in place. Each item has a separate key. Deleting an item removes just its key. Concurrent edits to one item can overwrite each other.

Links open in Paseo when selected. Progress and Workboard can coexist. Workboard does not synchronize with Progress JSONL files, the Progress CLI or `progress_*` tools. The current plugin also runs a server and a build step. Review [its permissions and storage](README.md#storage-and-git) before installing.

## Add cards as an agent

Pass a metadata patch to Paseo's `update_workspace` tool. Use a unique key for each item. Before editing a card, read it with `inspect_workspace` and send the complete replacement value for that key. Every card needs a `section` and `title`.

```json
{
  "metadata": {
    "paseo-workboard.item.paper-01": {
      "section": "research",
      "title": "Check the experiment setup",
      "stage": "active",
      "body": "Verify that both models use the same data split."
    },
    "paseo-workboard.item.check-01": {
      "section": "todo",
      "title": "Prepare the results table",
      "stage": "inbox"
    }
  }
}
```

The default editable section IDs are `research`, `todo` and `note`. Find custom IDs in `paseo-workboard.layout`. Valid stages are `inbox`, `active` and `done`. Titles allow up to 180 characters, bodies up to 4,000 and HTTP or HTTPS URLs up to 2,000. An optional `agentId` can link to a chat in the same workspace.

## Development

Use the [build and test commands](README.md#development) in your checkout. See [Sidebar views](https://paseo.sh/docs/plugins/sidebar-views.md), the [Plugin API](https://paseo.sh/docs/reference/plugins.md) and the [MIT license](LICENSE).
