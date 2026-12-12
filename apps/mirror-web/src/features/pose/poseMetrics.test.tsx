import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { classifyLandmarks, mapLandmarkToCanvas } from "./poseMetrics";
import { PoseOverlay } from "./PoseOverlay";
import type { NormalizedLandmark } from "./poseTypes";

function goodPose(): NormalizedLandmark[] {
  return Array.from({ length: 33 }, (_, i) => ({ x: i / 32, y: i / 32, visibility: 0.9, presence: 0.9 }));
}

describe("pose coordinate and confidence helpers", () => {
  it("validates required body anchors and classifies confidence", () => {
    expect(classifyLandmarks(null)).toBe("invalid");
    const low = goodPose();
    low[11].visibility = 0.1;
    expect(classifyLandmarks(low)).toBe("low_confidence");
    expect(classifyLandmarks(goodPose())).toBe("reliable");
  });

  it("maps normalized points through cover-crop and the preview mirror", () => {
    expect(mapLandmarkToCanvas({ x: 0, y: 0 }, 640, 480, 640, 480)).toEqual({ x: 640, y: 0 });
    expect(mapLandmarkToCanvas({ x: 1, y: 1 }, 640, 480, 640, 480)).toEqual({ x: 0, y: 480 });
    const cropped = mapLandmarkToCanvas({ x: 0, y: 0.5 }, 640, 480, 300, 450, true);
    expect(cropped?.x).toBe(450);
    expect(cropped?.y).toBe(225);
  });

  it("returns null for zero-sized or malformed dimensions", () => {
    expect(mapLandmarkToCanvas({ x: 0.5, y: 0.5 }, 0, 480, 100, 100)).toBeNull();
    expect(mapLandmarkToCanvas({ x: Number.NaN, y: 0.5 }, 640, 480, 100, 100)).toBeNull();
  });
});

describe("pose overlay canvas", () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it("sizes for device pixel ratio and redraws on resize", () => {
    const callbacks: Array<() => void> = [];
    class ResizeObserverMock {
      constructor(callback: () => void) { callbacks.push(callback); }
      observe = vi.fn();
      disconnect = vi.fn();
    }
    vi.stubGlobal("ResizeObserver", ResizeObserverMock);
    Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 2 });
    let width = 100; let height = 80;
    vi.spyOn(HTMLCanvasElement.prototype, "getBoundingClientRect").mockImplementation(() => ({
      x: 0, y: 0, left: 0, top: 0, right: width, bottom: height, width, height, toJSON: () => ({}),
    }));
    const ctx = {
      setTransform: vi.fn(), clearRect: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(),
      lineTo: vi.fn(), stroke: vi.fn(), arc: vi.fn(), fill: vi.fn(),
    };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
    const video = document.createElement("video");
    Object.defineProperties(video, { videoWidth: { value: 640 }, videoHeight: { value: 480 } });
    const ref = { current: video };
    const view = render(<PoseOverlay videoRef={ref} landmarks={goodPose()} state="tracking" />);
    const canvas = view.getByTestId("pose-overlay") as HTMLCanvasElement;
    expect(canvas.width).toBe(200);
    expect(canvas.height).toBe(160);
    expect(ctx.lineTo).toHaveBeenCalled();
    width = 120; height = 90;
    callbacks[0]();
    expect(canvas.width).toBe(240);
    expect(canvas.height).toBe(180);
    view.unmount();
  });

  it("clears landmarks when tracking is lost", () => {
    const ctx = { setTransform: vi.fn(), clearRect: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn(), arc: vi.fn(), fill: vi.fn() };
    vi.spyOn(HTMLCanvasElement.prototype, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 100, bottom: 80, width: 100, height: 80, toJSON: () => ({}),
    });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    const video = document.createElement("video");
    Object.defineProperties(video, { videoWidth: { value: 640 }, videoHeight: { value: 480 } });
    render(<PoseOverlay videoRef={{ current: video }} landmarks={null} state="no_pose" />);
    expect(ctx.lineTo).not.toHaveBeenCalled();
  });
});
