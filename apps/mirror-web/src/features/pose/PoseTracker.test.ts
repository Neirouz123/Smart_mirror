import { afterEach, describe, expect, it, vi } from "vitest";
import { PoseTracker } from "./PoseTracker";

function fakeWorker() {
  const listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();
  const worker = {
    addEventListener: vi.fn((type: string, listener: EventListenerOrEventListenerObject) => {
      const current = listeners.get(type) ?? new Set(); current.add(listener); listeners.set(type, current);
    }),
    removeEventListener: vi.fn((type: string, listener: EventListenerOrEventListenerObject) => listeners.get(type)?.delete(listener)),
    postMessage: vi.fn((message: { type: string }) => {
      if (message.type === "init") queueMicrotask(() => listeners.get("message")?.forEach((listener) => typeof listener === "function" && listener({ data: { type: "ready" } } as MessageEvent)));
      if (message.type === "dispose") queueMicrotask(() => listeners.get("message")?.forEach((listener) => typeof listener === "function" && listener({ data: { type: "disposed" } } as MessageEvent)));
    }),
    terminate: vi.fn(),
  } as unknown as Worker;
  return worker;
}

describe("PoseTracker worker lifecycle", () => {
  afterEach(() => vi.restoreAllMocks());
  it("transfers a frame bitmap to the worker and releases the worker once", async () => {
    const worker = fakeWorker();
    const tracker = new PoseTracker(() => worker);
    await tracker.ready;
    const bitmap = { close: vi.fn() } as unknown as ImageBitmap;
    tracker.postFrame(bitmap, 10);
    expect(worker.postMessage).toHaveBeenCalledWith({ type: "frame", bitmap, timestamp: 10 }, [bitmap]);
    const disposal = tracker.dispose();
    expect(tracker.dispose()).toBe(disposal);
    await disposal;
    expect(worker.postMessage).toHaveBeenCalledWith({ type: "dispose" });
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it("closes a bitmap instead of transferring it after disposal", async () => {
    const worker = fakeWorker();
    const tracker = new PoseTracker(() => worker);
    await tracker.ready;
    await tracker.dispose();
    const bitmap = { close: vi.fn() } as unknown as ImageBitmap;
    tracker.postFrame(bitmap, 20);
    expect(bitmap.close).toHaveBeenCalledOnce();
    expect(worker.postMessage).not.toHaveBeenCalledWith(expect.objectContaining({ type: "frame" }), expect.anything());
  });
});
