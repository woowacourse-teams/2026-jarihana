import { useMutation, useQuery } from "@tanstack/react-query";
import { useAuth } from "../auth/index.js";
import { installSpaceCatalog } from "./furnitureCatalog.js";
import { fetchFurnitureCatalog, fetchGroupSpace, fetchSpaceTemplates, saveGroupSpace } from "./api.js";
import { visibleSpaceTemplates } from "./christmasPlacement.js";

export const groupSpaceKeys = {
  detail: (groupId, memberId) => ["group-space", String(groupId), memberId]
};

export const furnitureCatalogQuery = {
  queryKey: ["space-furniture-catalog"],
  queryFn: async ({ signal }) => {
    const catalog = await fetchFurnitureCatalog(signal);
    signal.throwIfAborted();
    installSpaceCatalog(catalog);
    return catalog;
  },
  staleTime: 0,
  refetchOnMount: "always",
  refetchOnWindowFocus: true,
  refetchOnReconnect: true,
  refetchInterval: ({ state }) => state.status === "error" && state.data !== undefined ? 3000 : false,
  retry: false
};

export function useFurnitureCatalog() {
  return useQuery(furnitureCatalogQuery);
}

export function useSpaceTemplates(enabled = true) {
  const { member } = useAuth();
  return useQuery({
    queryKey: ["space-blueprint-templates"],
    queryFn: ({ signal }) => fetchSpaceTemplates(signal),
    select: (catalog) => visibleSpaceTemplates(catalog.templates, member?.avatarUrl),
    enabled,
    staleTime: 0,
    retry: false
  });
}

export function useGroupSpace(groupId, memberId) {
  return useQuery({
    queryKey: groupSpaceKeys.detail(groupId, memberId),
    queryFn: () => fetchGroupSpace(groupId),
    enabled: Boolean(groupId),
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
    refetchOnReconnect: false
  });
}

export function useSaveGroupSpace(groupId, previousRoom) {
  return useMutation({
    mutationFn: (values) => saveGroupSpace(groupId, values, previousRoom)
  });
}
