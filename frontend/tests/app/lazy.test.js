import { loadWithChunkRetry } from "../../src/shared/lazy";

it("모듈 실행 중 발생한 일반 오류는 재시도하거나 가리지 않는다", async () => {
  const error = new TypeError("module initialization failed");
  const load = jest.fn().mockRejectedValue(error);
  await expect(loadWithChunkRetry(load)).rejects.toBe(error);
  expect(load).toHaveBeenCalledTimes(1);
});

it("청크 요청은 500ms 후 한 번만 재시도하고 마지막 오류를 전달한다", async () => {
  jest.useFakeTimers();
  try {
    const first = Object.assign(new Error("Loading chunk 4886 failed."), { name: "ChunkLoadError" });
    const last = Object.assign(new Error("Loading chunk 4886 failed."), { name: "ChunkLoadError" });
    const load = jest.fn().mockRejectedValueOnce(first).mockRejectedValue(last);
    const result = expect(loadWithChunkRetry(load)).rejects.toBe(last);
    await jest.advanceTimersByTimeAsync(499);
    expect(load).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);
    await result;
    expect(load).toHaveBeenCalledTimes(2);
  } finally {
    jest.useRealTimers();
  }
});
