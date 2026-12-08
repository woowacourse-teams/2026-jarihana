import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { apiRequest } from "../../shared/api/index.js";
import { christmasOrnaments } from "./christmasOrnaments.js";

const player = z.object({ memberId: z.number().int().positive(), nickname: z.string() });
const eventState = z.object({
  myGiftIds: z.array(z.string()),
  giftRanking: z.array(player.extend({
    count: z.number().int(), rank: z.number().int().positive(), giftIds: z.array(z.string()).optional()
  })),
  snowmanWinner: player.nullable(),
  snowmanWinners: z.record(z.string(), player).optional(),
  ornaments: z.array(z.object({
    memberId: player.shape.memberId, author: z.string(), slot: z.string(),
    type: z.enum(Object.keys(christmasOrnaments)), message: z.string().nullish()
  }))
});
const actionResult = z.object({
  state: eventState,
  outcome: z.enum([
    "GIFT_FOUND", "GIFT_ALREADY_FOUND", "SNOWMAN_WRONG", "SNOWMAN_WON", "SNOWMAN_ALREADY_FOUND",
    "ORNAMENT_SAVED", "ORNAMENT_REMOVED"
  ])
});

export function useChristmasEvent(groupId, memberId, enabled) {
  const client = useQueryClient();
  const queryKey = ["group-christmas-event", String(groupId), String(memberId)];
  const route = `groups/${groupId}/christmas-event`;
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => apiRequest(route, { schema: eventState, signal, cache: "no-cache" }),
    enabled: Boolean(enabled && groupId && memberId),
    retry: false,
    refetchInterval: ({ state }) => state.status === "success" ? 15_000 : false
  });
  const mutation = useMutation({
    mutationFn: (json) => apiRequest(`${route}/actions`, { method: "post", json, schema: actionResult }),
    onSuccess: async ({ state }) => {
      await client.cancelQueries({ queryKey, exact: true });
      client.setQueryData(queryKey, state);
    },
    onError: (error) => {
      if (error.status === 409) void client.invalidateQueries({ queryKey, exact: true });
    }
  });
  return {
    state: query.data, queryFailed: query.isError, reload: query.refetch,
    submit: mutation.mutateAsync, saving: mutation.isPending
  };
}
