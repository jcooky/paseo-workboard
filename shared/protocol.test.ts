import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildLabel } from "./protocol.ts";

test("the version shown in the app matches the package", () => {
  const read = (name: string) => JSON.parse(readFileSync(new URL("../" + name, import.meta.url), "utf8"));
  const { version } = read("package.json");
  assert.equal(buildLabel, "v" + version);
  assert.equal(read("package-lock.json").version, version);
});
