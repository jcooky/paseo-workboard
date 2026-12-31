import { useMemo } from "react";
import { useRpc } from "@getpaseo/plugin/client";
import type { Action, ResultOf } from "../shared/protocol";
import { boardRpc } from "../shared/rpc";

export type Call = <const A extends Action>(action: A) => Promise<ResultOf<A>>;

// The contract covers every operation, so its reply is a union. Narrow it by the request here, once.
export function useCall(workspaceId: string): Call {
  const rpc = useRpc(boardRpc);
  return useMemo(
    () =>
      <const A extends Action>(action: A) =>
        rpc({ workspaceId, action }) as Promise<ResultOf<A>>,
    [rpc, workspaceId],
  );
}
