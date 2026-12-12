import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NormalizedLandmark, PoseWorkerMessage } from "./poseTypes";

const mocks = vi.hoisted(() => ({ trackers: [] as Array<{ emit: (data: PoseWorkerMessage) => void; dispose: ReturnType<typeof vi.fn> }>, readyError: "" }));
vi.mock("./PoseTracker", () => ({
  PoseTracker: class {
    listeners = new Set<(event: MessageEvent<PoseWorkerMessage>) => void>();
    worker = {
      addEventListener: (_name: string, callback: EventListenerOrEventListenerObject) => this.listeners.add(callback as (event: MessageEvent<PoseWorkerMessage>) => void),
      removeEventListener: (_name: string, callback: EventListenerOrEventListenerObject) => this.listeners.delete(callback as (event: MessageEvent<PoseWorkerMessage>) => void),
    } as unknown as Worker;
    ready = mocks.readyError ? Promise.reject(new Error(mocks.readyError)) : Promise.resolve();
    postFrame = vi.fn();
    dispose = vi.fn(async () => undefined);
    constructor() {
      mocks.trackers.push({ emit: (data) => this.listeners.forEach((listener) => listener({ data } as MessageEvent<PoseWorkerMessage>)), dispose: this.dispose });
    }
  },
}));

import { usePoseTracking } from "./usePoseTracking";

function pose(visibility = 0.9): NormalizedLandmark[] {
  return Array.from({ length: 33 }, (_, i) => ({ x: i / 32, y: i / 32, visibility, presence: visibility }));
}

describe("usePoseTracking", () => {
  beforeEach(() => {
    mocks.trackers.length = 0;
    mocks.readyError = "";
    vi.stubGlobal("requestAnimationFrame", vi.fn(() => 1));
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
});
