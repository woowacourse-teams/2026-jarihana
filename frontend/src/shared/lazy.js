import { lazy } from "react";

export function isChunkLoadError(error) {
  return error?.name === "ChunkLoadError";
}

export async function loadWithChunkRetry(loadModule) {
  try {
    return await loadModule();
  } catch (error) {
    if (!isChunkLoadError(error)) throw error;
    await new Promise((resolve) => setTimeout(resolve, 500));
    return loadModule();
  }
}

export function lazyNamed(loadModule, exportName = "default") {
  return lazy(async () => {
    const module = await loadWithChunkRetry(loadModule);
    return { default: module[exportName] };
  });
}
