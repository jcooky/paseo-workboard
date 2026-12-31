import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { build } from "esbuild";

mkdirSync("dist", { recursive: true });
const ui = await build({
  stdin: {
    contents:
      'import React from "react";import {createRoot} from "react-dom/client";window.React=React;window.ReactDOM={createRoot};',
    resolveDir: process.cwd(),
  },
  platform: "browser",
  define: { "process.env.NODE_ENV": '"production"' },
  minify: true,
  write: false,
  bundle: true,
});
const read = (path) => readFileSync(path, "utf8");
const tailwind = read("node_modules/@tailwindcss/browser/dist/index.global.js");
writeFileSync(
  "client/runtime.generated.ts",
  "export const reactSource=" +
    JSON.stringify(ui.outputFiles[0].text) +
    ";\nexport const tailwindSource=" +
    JSON.stringify(tailwind) +
    ";\n",
);
writeFileSync(
  "server/guide.generated.ts",
  "export const guide=" + JSON.stringify(read("skills/paseo-workboard/SKILL.md")) + ";\n",
);
await build({
  entryPoints: ["server/cli.ts"],
  platform: "node",
  target: "node22",
  format: "esm",
  outfile: "dist/workboard.mjs",
  bundle: true,
  banner: { js: "#!/usr/bin/env node" },
});
