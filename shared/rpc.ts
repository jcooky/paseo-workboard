import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
import { actionSchema, type Poll, type Result } from "./protocol";

const workspaceId = z.string().min(1);
// The client and server ship in one build, so replies are typed here and not validated again.
export const boardRpc = defineRpc({
  name: "workboard.run",
  input: z.object({ workspaceId, action: actionSchema }),
  output: z.custom<Result>(),
});
export const pollRpc = defineRpc({
  name: "workboard.poll",
  input: z.object({ workspaceId, since: z.number().optional() }),
  output: z.custom<Poll>(),
});
