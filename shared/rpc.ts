import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const boardRpc = defineRpc({
  name: "workboard.run",
  input: z.object({ workspaceId: z.string().min(1), request: z.string(), since: z.number().optional() }),
  output: z.string(),
});
