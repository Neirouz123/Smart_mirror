import { describe, expect, it, vi } from "vitest";
import { createPoseWorkerRuntime, type PoseLandmarkerLike, type PoseWorkerRequest } from "./poseWorkerRuntime";
import type { PoseWorkerMessage } from "./poseTypes";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function harness(createLandmarker: () => Promise<PoseLandmarkerLike>) {
  const messages: PoseWorkerMessage[] = [];
  const order: string[] = [];
  const scope = {
    postMessage: vi.fn((message: PoseWorkerMessage) => { messages.push(message); order.push(message.type); }),
    close: vi.fn(() => { order.push("close"); }),
  };
  const runtime = createPoseWorkerRuntime(scope, createLandmarker, () => 10);
  const send = (data: PoseWorkerRequest) => runtime.handleMessage({ data } as MessageEvent<PoseWorkerRequest>);
  return { messages, order, scope, runtime, send };
}

function model(overrides: Partial<PoseLandmarkerLike> = {}): PoseLandmarkerLike {
  return {
    close: vi.fn(),
    detectForVideo: vi.fn(() => ({ landmarks: [Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0 }))] })),
    ...overrides,
  };
}

describe("pose worker lifecycle", () => {
  it("waits for pending initialization, then closes its model before acknowledging and closing the worker", async () => {
    const creation = deferred<PoseLandmarkerLike>();
    const createdModel = model();
    const createLandmarker = vi.fn(() => creation.promise);
    const runtime = harness(createLandmarker);
    vi.mocked(createdModel.close).mockImplementation(() => { runtime.order.push("resource-close"); });

    runtime.send({ type: "init" });
    runtime.send({ type: "dispose" });
    runtime.send({ type: "dispose" });
    expect(runtime.runtime.state).toBe("disposing");
    expect(runtime.scope.close).not.toHaveBeenCalled();
    expect(runtime.messages).toEqual([]);

    creation.resolve(createdModel);
    await runtime.runtime.dispose();
    expect(createdModel.close).toHaveBeenCalledOnce();
    expect(runtime.order).toEqual(["resource-close", "disposed", "close"]);
    expect(runtime.messages.some(({ type }) => type === "ready")).toBe(false);
    expect(createLandmarker).toHaveBeenCalledOnce();
  });

  it("initializes once, emits ready once, performs inference, and disposes normally", async () => {
    const createdModel = model();
    const runtime = harness(async () => createdModel);
    runtime.send({ type: "init" });
    runtime.send({ type: "init" });
    await Promise.resolve();
    expect(runtime.messages.map(({ type }) => type)).toEqual(["ready"]);

    const bitmap = { close: vi.fn() } as unknown as ImageBitmap;
    runtime.send({ type: "frame", bitmap, timestamp: 8 });
    expect(createdModel.detectForVideo).toHaveBeenCalledWith(bitmap, 8);
    expect(bitmap.close).toHaveBeenCalledOnce();
    expect(runtime.messages[1]?.type).toBe("result");
    await runtime.runtime.dispose();
    expect(createdModel.close).toHaveBeenCalledOnce();
    expect(runtime.order.slice(-2)).toEqual(["disposed", "close"]);
  });

  it("communicates initialization errors and still completes safe disposal", async () => {
    const runtime = harness(async () => { throw new Error("model initialization failed"); });
    runtime.send({ type: "init" });
    await Promise.resolve();
    await Promise.resolve();
    expect(runtime.messages).toEqual([{ type: "error", message: "model initialization failed" }]);
    await runtime.runtime.dispose();
    expect(runtime.messages.map(({ type }) => type)).toEqual(["error", "disposed"]);
    expect(runtime.scope.close).toHaveBeenCalledOnce();
  });

  it("closes a resource once when disposal is repeated", async () => {
    const createdModel = model();
    const runtime = harness(async () => createdModel);
    runtime.send({ type: "init" });
    await Promise.resolve();
    const first = runtime.runtime.dispose();
    const second = runtime.runtime.dispose();
    expect(second).toBe(first);
    await Promise.all([first, second]);
    expect(createdModel.close).toHaveBeenCalledOnce();
    expect(runtime.messages.filter(({ type }) => type === "disposed")).toHaveLength(1);
    expect(runtime.scope.close).toHaveBeenCalledOnce();
  });

  it("ignores initialization and inference after disposal and closes late frame bitmaps", async () => {
    const createLandmarker = vi.fn(async () => model());
    const runtime = harness(createLandmarker);
    await runtime.runtime.dispose();
    const bitmap = { close: vi.fn() } as unknown as ImageBitmap;
    runtime.send({ type: "init" });
    runtime.send({ type: "frame", bitmap, timestamp: 1 });
    expect(createLandmarker).not.toHaveBeenCalled();
    expect(bitmap.close).toHaveBeenCalledOnce();
    expect(runtime.messages.map(({ type }) => type)).toEqual(["disposed"]);
  });

  it("disposes before startup and never creates the model", async () => {
    const createLandmarker = vi.fn(async () => model());
    const runtime = harness(createLandmarker);
    await runtime.runtime.dispose();
    expect(runtime.runtime.state).toBe("disposed");
    expect(createLandmarker).not.toHaveBeenCalled();
    expect(runtime.scope.close).toHaveBeenCalledOnce();
  });
});
