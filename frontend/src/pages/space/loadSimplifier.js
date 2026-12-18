// Keep the existing geometry if WebAssembly or the optional chunk is unavailable.
export async function loadSimplifier() {
  try {
    const { MeshoptSimplifier } = await import("three/addons/libs/meshopt_simplifier.module.js");
    if (!MeshoptSimplifier.supported) return;
    await MeshoptSimplifier.ready;
    return MeshoptSimplifier;
  } catch {
    return undefined;
  }
}
