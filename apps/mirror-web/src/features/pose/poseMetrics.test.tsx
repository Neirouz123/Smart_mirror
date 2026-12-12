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

  it("maps the same-aspect preview without stretching and mirrors its x coordinate", () => {
    expect(mapLandmarkToCanvas({ x: 0.25, y: 0.75 }, 640, 480, 320, 240, false)).toEqual({ x: 80, y: 180 });
    expect(mapLandmarkToCanvas({ x: 0.25, y: 0.75 }, 640, 480, 320, 240, true)).toEqual({ x: 240, y: 180 });
  });

  it("maps exact normalized boundaries for 16:9 video into a landscape container", () => {
    expect(mapLandmarkToCanvas({ x: 0, y: 0 }, 1920, 1080, 1600, 900, false)).toEqual({ x: 0, y: 0 });
    expect(mapLandmarkToCanvas({ x: 1, y: 1 }, 1920, 1080, 1600, 900, false)).toEqual({ x: 1600, y: 900 });
    expect(mapLandmarkToCanvas({ x: 0, y: 0 }, 1920, 1080, 1600, 900, true)).toEqual({ x: 1600, y: 0 });
    expect(mapLandmarkToCanvas({ x: 1, y: 1 }, 1920, 1080, 1600, 900, true)).toEqual({ x: 0, y: 900 });
  });

  it("applies object-fit:cover horizontal cropping for a portrait preview", () => {
    // 4:3 video in a 2:3 canvas scales to 600×450 and crops 150 px from each side.
    expect(mapLandmarkToCanvas({ x: 0.25, y: 0.5 }, 640, 480, 300, 450, false)).toEqual({ x: 0, y: 225 });
    expect(mapLandmarkToCanvas({ x: 0.25, y: 0.5 }, 640, 480, 300, 450, true)).toEqual({ x: 300, y: 225 });
  });

  it("applies object-fit:cover vertical cropping for a wide landscape preview", () => {
    // 4:3 video in a 16:9 canvas scales to 800×600 and crops 75 px top and bottom.
    expect(mapLandmarkToCanvas({ x: 0.25, y: 0.25 }, 640, 480, 800, 450, false)).toEqual({ x: 200, y: 75 });
    expect(mapLandmarkToCanvas({ x: 0.25, y: 0.25 }, 640, 480, 800, 450, true)).toEqual({ x: 600, y: 75 });
  });

  it("maps portrait source video into a landscape cover container without distortion", () => {
    // 3:4 video fills the 16:9 width and is cropped vertically.
    expect(mapLandmarkToCanvas({ x: 0.5, y: 0.5 }, 480, 640, 800, 450, false)).toEqual({ x: 400, y: 225 });
  });

  it("keeps out-of-frame normalized points outside the canvas for clipping", () => {
    expect(mapLandmarkToCanvas({ x: -0.1, y: 1.2 }, 640, 480, 640, 480, false)).toEqual({ x: -64, y: 576 });
    expect(mapLandmarkToCanvas({ x: 1.1, y: -0.2 }, 640, 480, 640, 480, true)).toEqual({ x: -64, y: -96 });
  });

  it("returns null for zero-sized or malformed dimensions", () => {
    expect(mapLandmarkToCanvas({ x: 0.5, y: 0.5 }, 0, 480, 100, 100)).toBeNull();
    expect(mapLandmarkToCanvas({ x: 0.5, y: 0.5 }, 640, 0, 100, 100)).toBeNull();
    expect(mapLandmarkToCanvas({ x: 0.5, y: 0.5 }, 640, 480, 0, 100)).toBeNull();
    expect(mapLandmarkToCanvas({ x: 0.5, y: 0.5 }, 640, 480, 100, 0)).toBeNull();
    expect(mapLandmarkToCanvas({ x: Number.NaN, y: 0.5 }, 640, 480, 100, 100)).toBeNull();
    expect(mapLandmarkToCanvas({ x: 0.5, y: Number.POSITIVE_INFINITY }, 640, 480, 100, 100)).toBeNull();
    expect(mapLandmarkToCanvas({ x: 0.5, y: 0.5 }, Number.POSITIVE_INFINITY, 480, 100, 100)).toBeNull();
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
