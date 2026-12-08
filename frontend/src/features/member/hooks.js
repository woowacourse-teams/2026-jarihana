import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";

import { getSafeNextCursor } from "../../entities/cursor/index.js";
import { captureEvent } from "../../shared/analytics/index.js";
import { groupKeys } from "../group/index.js";
import { fetchMembers, signupMember, transferLeader } from "./api.js";

export const memberKeys = {
  all: ["group-members"],
  lists: () => ["group-members", "list"],
  list: (groupId) => ["group-members", "list", String(groupId)],
  greeters: (groupId) => [...memberKeys.list(groupId), "greeters"]
};

export function useInfiniteGroupMembers(groupId, { forGreeters = false } = {}) {
  return useInfiniteQuery({
    queryKey: forGreeters ? memberKeys.greeters(groupId) : memberKeys.list(groupId),
    initialPageParam: null,
    queryFn: ({ pageParam }) => fetchMembers(groupId, { cursor: pageParam, includeAvatar: forGreeters || undefined }),
    getNextPageParam: getSafeNextCursor,
    enabled: Boolean(groupId)
  });
}

export function useTransferLeader(groupId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ groupMemberId }) => transferLeader(groupId, groupMemberId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: memberKeys.list(groupId) }),
        queryClient.invalidateQueries({ queryKey: groupKeys.detail(groupId) }),
        queryClient.invalidateQueries({ queryKey: groupKeys.lists() })
      ]);
    }
  });
}

export function useSignupMember() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: signupMember,
    onSuccess: (member) => {
      captureEvent("signup_completed", { member_id: member.id });
      return queryClient.invalidateQueries();
    }
  });
}
