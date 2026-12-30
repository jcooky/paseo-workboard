import { lstatSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

// Paseo 0.22.3's plugin SDK connection omits the opt-in projectless_workspaces
// capability. Only accept a daemon-owned managed path if the SDK returns null.
// Clients never supply directories, and neither path component may be a symlink.
export function managedRoot(id: string, home = process.env.PASEO_HOME || join(homedir(), ".paseo")) {
  if (!/^wks_[0-9a-f]{16}$/.test(id)) return null;
  const root = join(home, "workspaces");
  const dir = join(root, id);
  if (
    !lstatSync(root, { throwIfNoEntry: false })?.isDirectory() ||
    !lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()
  )
    return null;
  return realpathSync(dir) === join(realpathSync(root), id) ? dir : null;
}
