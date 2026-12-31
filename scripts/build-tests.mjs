// Node cannot run TSX or React Native. Bundle the component tests against the doubles in client/testing.

import { rmSync } from "node:fs";
import { build } from "esbuild";

rmSync("dist/test", { recursive: true, force: true });
await build({
  entryPoints: ["client/document.test.tsx"],
  outdir: "dist/test",
  outExtension: { ".js": ".mjs" },
  bundle: true,
  platform: "node",
  format: "esm",
  jsx: "automatic",
  packages: "external",
  sourcemap: "inline",
  alias: {
    "react-native": "./client/testing/react-native.tsx",
    "@getpaseo/plugin/client/ui": "./client/testing/paseo.tsx",
    "@getpaseo/plugin/client": "./client/testing/paseo.tsx",
  },
});
