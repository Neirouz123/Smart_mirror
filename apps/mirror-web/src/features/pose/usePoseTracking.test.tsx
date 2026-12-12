import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NormalizedLandmark, PoseWorkerMessage } from "./poseTypes";

const mocks = vi.hoisted(() => ({
  trackers: [] as Array<{ emit: (data: PoseWorkerMessage) => void; crash: () => void; messageError: () => void; postFrame: ReturnType<typeof vi.fn>; dispose: ReturnType<typeof vi.fn>; resolveReady: () => void }>,
  readyError: "", constructorError: "", holdDisposals: false, pendingDisposals: [] as Array<() => void>,
  pendingReady: false,
}));
vi.mock("./PoseTracker", () => ({
  PoseTracker: class {
    listeners = new Map<string, Set<(event: Event) => void>>();
    worker = {
      addEventListener: (name: string, callback: EventListenerOrEventListenerObject) => {
        const listeners = this.listeners.get(name) ?? new Set();
        listeners.add(callback as (event: Event) => void); this.listeners.set(name, listeners);
      },
      removeEventListener: (name: string, callback: EventListenerOrEventListenerObject) => this.listeners.get(name)?.delete(callback as (event: Event) => void),
    } as unknown as Worker;
    ready: Promise<void>;
    resolveReady: () => void = () => undefined;
    rejectReady: (error: Error) => void = () => undefined;
    postFrame = vi.fn();
    dispose = vi.fn(() => {
      this.rejectReady(new Error("Pose tracker was disposed before initialization completed."));
      return mocks.holdDisposals
        ? new Promise<void>((resolve) => mocks.pendingDisposals.push(resolve))
        : Promise.resolve();
    });
    constructor() {
      if (mocks.pendingReady) {
        this.ready = new Promise<void>((resolve, reject) => {
          this.resolveReady = resolve;
          this.rejectReady = reject;
        });
      } else this.ready = mocks.readyError ? Promise.reject(new Error(mocks.readyError)) : Promise.resolve();
      if (mocks.constructorError) {
        const message = mocks.constructorError;
        mocks.constructorError = "";
        throw new Error(message);
      }
      mocks.trackers.push({
        emit: (data) => this.listeners.get("message")?.forEach((listener) => listener({ data } as MessageEvent<PoseWorkerMessage>)),
        crash: () => this.listeners.get("error")?.forEach((listener) => listener({ message: "worker crashed" } as ErrorEvent)),
        messageError: () => this.listeners.get("messageerror")?.forEach((listener) => listener(new Event("messageerror"))),
        postFrame: this.postFrame,
        dispose: this.dispose,
        resolveReady: this.resolveReady,
      });
    }
  },
}));

import { usePoseTracking } from "./usePoseTracking";
let rafCallbacks: Array<(time: number) => void> = [];

function flushAnimationFrames(time: number) {
  const callbacks = rafCallbacks;
  rafCallbacks = [];
  act(() => callbacks.forEach((callback) => callback(time)));
}

function pose(visibility = 0.9): NormalizedLandmark[] {
  return Array.from({ length: 33 }, (_, i) => ({ x: i / 32, y: i / 32, visibility, presence: visibility }));
}

describe("usePoseTracking", () => {
  beforeEach(() => {
    mocks.trackers.length = 0;
    mocks.readyError = "";
    mocks.constructorError = "";
    mocks.holdDisposals = false;
    mocks.pendingDisposals.length = 0;
    mocks.pendingReady = false;
    rafCallbacks = [];
    vi.stubGlobal("requestAnimationFrame", vi.fn((callback: FrameRequestCallback) => { rafCallbacks.push(callback); return rafCallbacks.length; }));
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ close: vi.fn() })));
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it("distinguishes no pose and low confidence, then recovers when a pose returns", async () => {
    const video = document.createElement("video");
    Object.defineProperties(video, { readyState: { value: 2 }, currentTime: { value: 1 } });
    const videoRef = { current: video };
    const result = renderHook(() => usePoseTracking(videoRef, true));
    act(() => result.result.current.setEnabled(true));
    await waitFor(() => expect(result.result.current.state).toBe("ready"));
    const tracker = mocks.trackers[0];
    act(() => tracker.emit({ type: "result", payload: { landmarks: null, inferenceMs: 4, timestamp: 1 } }));
    expect(result.result.current.state).toBe("no_pose");
    expect(result.result.current.landmarks).toBeNull();
    act(() => tracker.emit({ type: "result", payload: { landmarks: pose(0.1), inferenceMs: 5, timestamp: 2 } }));
    expect(result.result.current.state).toBe("low_confidence");
    act(() => tracker.emit({ type: "result", payload: { landmarks: pose(), inferenceMs: 6, timestamp: 3 } }));
    expect(result.result.current.state).toBe("tracking");
    expect(result.result.current.landmarks).toHaveLength(33);
    result.unmount();
    await waitFor(() => expect(tracker.dispose).toHaveBeenCalledOnce());
  });

  it("reports recoverable initialization errors and disposes the worker", async () => {
    mocks.readyError = "local model is missing";
    const videoRef = { current: document.createElement("video") };
    const result = renderHook(() => usePoseTracking(videoRef, true));
    act(() => result.result.current.setEnabled(true));
    await waitFor(() => expect(result.result.current.state).toBe("error"));
    expect(result.result.current.message).toMatch(/model is missing/);
    expect(mocks.trackers[0].dispose).toHaveBeenCalledOnce();
  });

  it("surfaces a synchronous worker-constructor failure and allows retry", async () => {
    mocks.constructorError = "worker constructor blocked";
    const videoRef = { current: document.createElement("video") };
    const result = renderHook(() => usePoseTracking(videoRef, true));
    act(() => result.result.current.setEnabled(true));
    await waitFor(() => expect(result.result.current.state).toBe("error"));
    expect(result.result.current.message).toContain("worker constructor blocked");
    expect(mocks.trackers).toHaveLength(0);

    act(() => result.result.current.setEnabled(false));
    await waitFor(() => expect(result.result.current.state).toBe("disabled"));
    act(() => result.result.current.setEnabled(true));
    await waitFor(() => expect(result.result.current.state).toBe("ready"));
    expect(mocks.trackers).toHaveLength(1);
    result.unmount();
  });

  it("disposes inference when camera becomes inactive", async () => {
    const videoRef = { current: document.createElement("video") };
    const result = renderHook(({ active }) => usePoseTracking(videoRef, active), { initialProps: { active: true } });
    act(() => result.result.current.setEnabled(true));
    await waitFor(() => expect(result.result.current.state).toBe("ready"));
    const tracker = mocks.trackers[0];
    result.rerender({ active: false });
    await waitFor(() => expect(result.result.current.state).toBe("disabled"));
    await waitFor(() => expect(tracker.dispose).toHaveBeenCalledOnce());
  });

  it("does not create a worker when tracking remains disabled", () => {
    const videoRef = { current: document.createElement("video") };
    renderHook(() => usePoseTracking(videoRef, true));
    expect(mocks.trackers).toHaveLength(0);
  });

  it("disposes a runtime-failed worker and creates a fresh worker after retry", async () => {
    const videoRef = { current: document.createElement("video") };
    const result = renderHook(() => usePoseTracking(videoRef, true));
    act(() => result.result.current.setEnabled(true));
    await waitFor(() => expect(result.result.current.state).toBe("ready"));

    const failedTracker = mocks.trackers[0];
    act(() => failedTracker.crash());
    await waitFor(() => expect(result.result.current.state).toBe("error"));
    await waitFor(() => expect(failedTracker.dispose).toHaveBeenCalledOnce());

    act(() => result.result.current.setEnabled(false));
    await waitFor(() => expect(result.result.current.state).toBe("disabled"));
    act(() => result.result.current.setEnabled(true));
    await waitFor(() => expect(mocks.trackers).toHaveLength(2));
    await waitFor(() => expect(result.result.current.state).toBe("ready"));
    expect(mocks.trackers[1]).not.toBe(failedTracker);
    act(() => failedTracker.emit({ type: "result", payload: { landmarks: pose(), inferenceMs: 4, timestamp: 1 } }));
    expect(result.result.current.state).toBe("ready");
    result.unmount();
  });

  it("waits for worker disposal before creating a replacement model worker", async () => {
    mocks.holdDisposals = true;
    const videoRef = { current: document.createElement("video") };
    const result = renderHook(() => usePoseTracking(videoRef, true));
    act(() => result.result.current.setEnabled(true));
    await waitFor(() => expect(result.result.current.state).toBe("ready"));
    const original = mocks.trackers[0];

    act(() => result.result.current.setEnabled(false));
    await waitFor(() => expect(result.result.current.state).toBe("disabled"));
    await waitFor(() => expect(original.dispose).toHaveBeenCalledOnce());
    expect(mocks.pendingDisposals).toHaveLength(1);

    act(() => result.result.current.setEnabled(true));
    await act(async () => { await Promise.resolve(); });
    expect(mocks.trackers).toHaveLength(1);

    act(() => mocks.pendingDisposals[0]());
    await waitFor(() => expect(mocks.trackers).toHaveLength(2));
    await waitFor(() => expect(result.result.current.state).toBe("ready"));
    expect(mocks.trackers[1]).not.toBe(original);
    mocks.holdDisposals = false;
    result.unmount();
  });

  it("cancels initialization before disabling and ignores stale messages after a rapid retry", async () => {
    mocks.pendingReady = true;
    const videoRef = { current: document.createElement("video") };
    const result = renderHook(() => usePoseTracking(videoRef, true));
    act(() => result.result.current.setEnabled(true));
    await waitFor(() => expect(mocks.trackers).toHaveLength(1));
    const oldTracker = mocks.trackers[0];

    act(() => result.result.current.setEnabled(false));
    await waitFor(() => expect(result.result.current.state).toBe("disabled"));
    await waitFor(() => expect(oldTracker.dispose).toHaveBeenCalledOnce());

    mocks.pendingReady = false;
    act(() => result.result.current.setEnabled(true));
    await waitFor(() => expect(mocks.trackers).toHaveLength(2));
    await waitFor(() => expect(result.result.current.state).toBe("ready"));
    act(() => oldTracker.emit({ type: "ready" }));
    act(() => oldTracker.emit({ type: "result", payload: { landmarks: pose(), inferenceMs: 4, timestamp: 1 } }));
    expect(result.result.current.landmarks).toBeNull();
    act(() => mocks.trackers[1].emit({ type: "result", payload: { landmarks: pose(), inferenceMs: 4, timestamp: 2 } }));
    expect(result.result.current.state).toBe("tracking");
    result.unmount();
  });

  it("disposes the worker on messageerror and ignores errors after tracking is disabled", async () => {
    const videoRef = { current: document.createElement("video") };
    const result = renderHook(() => usePoseTracking(videoRef, true));
    act(() => result.result.current.setEnabled(true));
    await waitFor(() => expect(result.result.current.state).toBe("ready"));
    const tracker = mocks.trackers[0];
    act(() => tracker.messageError());
    await waitFor(() => expect(result.result.current.state).toBe("error"));
    await waitFor(() => expect(tracker.dispose).toHaveBeenCalledOnce());
    act(() => result.result.current.setEnabled(false));
    await waitFor(() => expect(result.result.current.state).toBe("disabled"));
    act(() => tracker.crash());
    expect(result.result.current.state).toBe("disabled");
  });

  it("disposes tracking when camera frame creation rejects", async () => {
    const video = document.createElement("video");
    Object.defineProperties(video, { readyState: { value: 2 }, currentTime: { value: 1 } });
    const videoRef = { current: video };
    vi.stubGlobal("createImageBitmap", vi.fn().mockRejectedValue(new Error("frame unavailable")));
    const result = renderHook(() => usePoseTracking(videoRef, true));
    act(() => result.result.current.setEnabled(true));
    await waitFor(() => expect(result.result.current.state).toBe("ready"));
    flushAnimationFrames(200);
    await waitFor(() => expect(result.result.current.state).toBe("error"));
    expect(result.result.current.message).toBe("frame unavailable");
    await waitFor(() => expect(mocks.trackers[0].dispose).toHaveBeenCalledOnce());
  });

  it("closes a captured bitmap if tracking stops before worker transfer", async () => {
    const video = document.createElement("video");
    Object.defineProperties(video, { readyState: { value: 2 }, currentTime: { value: 1 } });
    const videoRef = { current: video };
    let resolveBitmap!: (bitmap: ImageBitmap) => void;
    vi.stubGlobal("createImageBitmap", vi.fn(() => new Promise<ImageBitmap>((resolve) => { resolveBitmap = resolve; })));
    const result = renderHook(({ active }) => usePoseTracking(videoRef, active), { initialProps: { active: true } });
    act(() => result.result.current.setEnabled(true));
    await waitFor(() => expect(result.result.current.state).toBe("ready"));
    flushAnimationFrames(200);
    await waitFor(() => expect(createImageBitmap).toHaveBeenCalledOnce());

    result.rerender({ active: false });
    await waitFor(() => expect(result.result.current.state).toBe("disabled"));
    const bitmap = { close: vi.fn() } as unknown as ImageBitmap;
    await act(async () => { resolveBitmap(bitmap); });
    expect(bitmap.close).toHaveBeenCalledOnce();
    expect(mocks.trackers[0].postFrame).not.toHaveBeenCalled();
  });
});
