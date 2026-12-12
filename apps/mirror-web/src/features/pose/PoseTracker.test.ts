import { afterEach, describe, expect, it, vi } from "vitest";
import { PoseTracker } from "./PoseTracker";

function fakeWorker(options: { throwOnInit?: boolean; throwOnFrame?: boolean } = {}) {
  const listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();
  const worker = {
    addEventListener: vi.fn((type: string, listener: EventListenerOrEventListenerObject) => {
      const current = listeners.get(type) ?? new Set(); current.add(listener); listeners.set(type, current);
    }),
    removeEventListener: vi.fn((type: string, listener: EventListenerOrEventListenerObject) => listeners.get(type)?.delete(listener)),
    postMessage: vi.fn((message: { type: string }) => {
      if (message.type === "init" && options.throwOnInit) throw new Error("init post failed");
      if (message.type === "frame" && options.throwOnFrame) throw new Error("frame post failed");
      if (message.type === "init") queueMicrotask(() => listeners.get("message")?.forEach((listener) => typeof listener === "function" && listener({ data: { type: "ready" } } as MessageEvent)));
      if (message.type === "dispose") queueMicrotask(() => listeners.get("message")?.forEach((listener) => typeof listener === "function" && listener({ data: { type: "disposed" } } as MessageEvent)));
    }),
    terminate: vi.fn(),
  } as unknown as Worker;
  return worker;
}

describe("PoseTracker worker lifecycle", () => {
  afterEach(() => vi.restoreAllMocks());
  it("terminates a worker when its initial message cannot be posted", () => {
    const worker = fakeWorker({ throwOnInit: true });
    expect(() => new PoseTracker(() => worker)).toThrow("init post failed");
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(worker.removeEventListener).toHaveBeenCalledTimes(3);
  });

  it("rejects initialization when the worker emits messageerror", async () => {
    const worker = fakeWorker();
    const tracker = new PoseTracker(() => worker);
    const event = new Event("messageerror");
    const messageErrorHandler = vi.mocked(worker.addEventListener).mock.calls.find(([type]) => type === "messageerror")?.[1];
    expect(messageErrorHandler).toBeDefined();
    (messageErrorHandler as EventListener)(event);
    await expect(tracker.ready).rejects.toThrow("unreadable initialization message");
    await tracker.dispose();
  });

  it("closes a frame bitmap when transferring it to the worker throws", async () => {
    const worker = fakeWorker({ throwOnFrame: true });
    const tracker = new PoseTracker(() => worker);
    await tracker.ready;
    const bitmap = { close: vi.fn() } as unknown as ImageBitmap;
    expect(() => tracker.postFrame(bitmap, 5)).toThrow("frame post failed");
    expect(bitmap.close).toHaveBeenCalledOnce();
    await tracker.dispose();
  });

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

  it("settles pending readiness when disposed and waits for the worker cleanup acknowledgment", async () => {
    const listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();
    const worker = {
      addEventListener: vi.fn((type: string, listener: EventListenerOrEventListenerObject) => {
        const current = listeners.get(type) ?? new Set(); current.add(listener); listeners.set(type, current);
      }),
      removeEventListener: vi.fn((type: string, listener: EventListenerOrEventListenerObject) => listeners.get(type)?.delete(listener)),
      postMessage: vi.fn(),
      terminate: vi.fn(),
    } as unknown as Worker;
    const tracker = new PoseTracker(() => worker);
    const readiness = expect(tracker.ready).rejects.toThrow("disposed before initialization");
    const disposal = tracker.dispose();
    await readiness;
    await Promise.resolve();
    expect(worker.terminate).not.toHaveBeenCalled();

    listeners.get("message")?.forEach((listener) => {
      if (typeof listener === "function") listener({ data: { type: "disposed" } } as MessageEvent);
    });
    await disposal;
    expect(worker.terminate).toHaveBeenCalledOnce();
  });
});
