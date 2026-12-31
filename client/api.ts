import { useRpc, type WorkspaceRef } from "@getpaseo/plugin/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import type { Action, Poll, ResultOf, Signal } from "../shared/protocol";
import { boardRpc, pollRpc } from "../shared/rpc";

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

const noSignals: Signal[] = [];

/** The current revision with its live data. `watch` checks for changes every three seconds. */
export function useBoard(reference: WorkspaceRef, call: Call, watch: boolean) {
  const poll = useRpc(pollRpc);
  const cache = useQueryClient();
  const queryKey = ["workboard-doc", reference.key];
  const state = useQuery({
    queryKey,
    queryFn: async () => {
      const previous = cache.getQueryData<Poll>(queryKey);
      const current = await poll({ workspaceId: reference.id, since: previous?.cursor });
      return {
        ...current,
        data: current.data ?? previous?.data ?? noSignals,
        progress: current.progress ?? previous?.progress,
      };
    },
    refetchInterval: watch ? 3000 : false,
    retry: 1,
  });
  const head = state.data?.version ?? 0;
  const page = useQuery({
    queryKey: [...queryKey, head],
    enabled: !!head,
    staleTime: Infinity,
    queryFn: () => call({ op: "read", version: head }),
  });
  const live = state.data?.data ?? noSignals;
  return { state, page, head, live, refresh: () => cache.invalidateQueries({ queryKey, exact: true }) };
}
