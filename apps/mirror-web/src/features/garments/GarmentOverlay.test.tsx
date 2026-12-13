import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { GARMENTS } from "./garmentCatalog";
import { calculateGarmentGeometry } from "./garmentGeometry";
import { GarmentOverlay } from "./GarmentOverlay";
import type { GarmentAssetStatus } from "./GarmentOverlay";
import type { NormalizedLandmark } from "../pose/poseTypes";

const images: Array<{ src: string; trigger: (type: "load" | "error") => void }> = [];
const stableAssetStatus = (_status: GarmentAssetStatus) => undefined;
let frames = new Map<number, FrameRequestCallback>();
let frameId = 0;
const resizeObservers: Array<{ callback: ResizeObserverCallback; disconnect: ReturnType<typeof vi.fn> }> = [];

class ImageMock extends EventTarget {
  complete = false;
  naturalWidth = 320;
  naturalHeight = 360;
  private source = "";
  get src() { return this.source; }
  set src(value: string) {
    this.source = value;
    images.push({ src: value, trigger: (type) => { this.complete = type === "load"; if (type === "error") this.naturalWidth = 0; this.dispatchEvent(new Event(type)); } });
  }
}

function goodPose(offset = 0): NormalizedLandmark[] {
  const points = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.9, presence: 0.9 }));
  points[11] = { x: 0.35 + offset, y: 0.3, visibility: 0.9, presence: 0.9 };
  points[12] = { x: 0.65 + offset, y: 0.32, visibility: 0.9, presence: 0.9 };
  points[23] = { x: 0.4 + offset, y: 0.65, visibility: 0.9, presence: 0.9 };
  points[24] = { x: 0.6 + offset, y: 0.65, visibility: 0.9, presence: 0.9 };
  return points;
}

function advanceFrame(timestamp: number) {
  const entry = frames.entries().next().value as [number, FrameRequestCallback] | undefined;
  if (!entry) throw new Error("No animation frame is scheduled");
  const [id, callback] = entry;
  frames.delete(id);
  act(() => callback(timestamp));
}

describe("garment overlay canvas", () => {
  beforeEach(() => {
    frames = new Map();
    frameId = 0;
    resizeObservers.length = 0;
    vi.stubGlobal("Image", ImageMock);
    vi.stubGlobal("requestAnimationFrame", vi.fn((callback: FrameRequestCallback) => {
      const id = ++frameId;
      frames.set(id, callback);
      return id;
    }));
    vi.stubGlobal("cancelAnimationFrame", vi.fn((id: number) => { frames.delete(id); }));
    vi.stubGlobal("ResizeObserver", class {
      private callback: ResizeObserverCallback;
      disconnect = vi.fn();
      constructor(callback: ResizeObserverCallback) { this.callback = callback; resizeObservers.push({ callback, disconnect: this.disconnect }); }
      observe() {}
      trigger() { this.callback([], this as unknown as ResizeObserver); }
    });
    Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 2 });
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); images.length = 0; });

  function setup() {
    let bounds = { x: 0, y: 0, left: 0, top: 0, right: 200, bottom: 160, width: 200, height: 160, toJSON: () => ({}) };
    const boundsSpy = vi.spyOn(HTMLCanvasElement.prototype, "getBoundingClientRect").mockImplementation(() => bounds);
    const context = {
      setTransform: vi.fn(), clearRect: vi.fn(), save: vi.fn(), translate: vi.fn(), rotate: vi.fn(),
      drawImage: vi.fn(), fillRect: vi.fn(), restore: vi.fn(),
      globalCompositeOperation: "source-over", globalAlpha: 1, fillStyle: "",
    };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as unknown as CanvasRenderingContext2D);
    const video = document.createElement("video");
    Object.defineProperties(video, { videoWidth: { value: 640 }, videoHeight: { value: 480 } });
    return {
      context,
      videoRef: { current: video },
      setBounds: (width: number, height: number) => {
        bounds = { x: 0, y: 0, left: 0, top: 0, right: width, bottom: height, width, height, toJSON: () => ({}) };
      },
      boundsSpy,
    };
  }

  const renderOverlay = (videoRef: { current: HTMLVideoElement }, props: Partial<{
    garment: typeof GARMENTS[keyof typeof GARMENTS] | null;
    color: string;
    landmarks: NormalizedLandmark[] | null;
    state: "tracking" | "no_pose" | "low_confidence" | "loading";
    onAssetStatus: (status: GarmentAssetStatus) => void;
  }> = {}) => render(<GarmentOverlay
    videoRef={videoRef}
    garment={props.garment === undefined ? GARMENTS["studio-tee"] : props.garment}
    color={props.color ?? "#a9b7a2"}
    landmarks={props.landmarks === undefined ? goodPose() : props.landmarks}
    state={props.state ?? "tracking"}
    onAssetStatus={props.onAssetStatus ?? stableAssetStatus}
  />);

  async function loadAsset() {
    await act(async () => {
      images[0].trigger("load");
      await Promise.resolve();
    });
  }

  it("waits for a valid tracked pose and loaded local asset before starting one RAF loop", async () => {
    const { videoRef } = setup();
    const view = renderOverlay(videoRef, { state: "no_pose", landmarks: null });
    expect(frames.size).toBe(0);
    expect(images[0].src).toBe("/garments/studio-cotton-tee.svg");
    await loadAsset();
    expect(frames.size).toBe(0);
    view.rerender(<GarmentOverlay videoRef={videoRef} garment={GARMENTS["studio-tee"]} color="#a9b7a2" landmarks={goodPose()} state="tracking" onAssetStatus={stableAssetStatus} />);
    expect(frames.size).toBe(1);
    expect(requestAnimationFrame).toHaveBeenCalledOnce();
  });

  it("sizes for DPR, advances the current geometry between pose updates, and does not duplicate frames", async () => {
    const { context, videoRef } = setup();
    const view = renderOverlay(videoRef);
    const canvas = view.getByTestId("garment-overlay") as HTMLCanvasElement;
    expect(canvas.width).toBe(400);
    expect(context.drawImage).not.toHaveBeenCalled();
    await loadAsset();
    advanceFrame(100);
    expect(canvas.width).toBe(400);
    expect(canvas.height).toBe(320);
    expect(context.drawImage).toHaveBeenCalledOnce();
    expect(frames.size).toBe(1);

    view.rerender(<GarmentOverlay videoRef={videoRef} garment={GARMENTS["studio-tee"]} color="#a9b7a2" landmarks={goodPose(0.06)} state="tracking" onAssetStatus={stableAssetStatus} />);
    expect(frames.size).toBe(1);
    advanceFrame(116);
    expect(context.drawImage).toHaveBeenCalledTimes(2);
    expect(frames.size).toBe(1);
  });

  it("cancels its pending animation frame and disconnects the resize observer on unmount", async () => {
    const { videoRef } = setup();
    const view = renderOverlay(videoRef);
    await loadAsset();
    const pendingFrame = [...frames.keys()][0];
    view.unmount();
    expect(cancelAnimationFrame).toHaveBeenCalledWith(pendingFrame);
    expect(frames.size).toBe(0);
    expect(resizeObservers[0].disconnect).toHaveBeenCalledOnce();
  });

  it("hides on tracking loss and reacquires from the new pose without stale geometry", async () => {
    const { context, videoRef } = setup();
    const view = renderOverlay(videoRef);
    await loadAsset();
    advanceFrame(100);
    expect(context.drawImage).toHaveBeenCalledOnce();

    view.rerender(<GarmentOverlay videoRef={videoRef} garment={GARMENTS["studio-tee"]} color="#a9b7a2" landmarks={null} state="no_pose" onAssetStatus={stableAssetStatus} />);
    expect(frames.size).toBe(0);
    expect(cancelAnimationFrame).toHaveBeenCalled();
    expect(context.clearRect).toHaveBeenCalled();

    const recoveredPose = goodPose(-0.05);
    view.rerender(<GarmentOverlay videoRef={videoRef} garment={GARMENTS["studio-tee"]} color="#a9b7a2" landmarks={recoveredPose} state="tracking" onAssetStatus={stableAssetStatus} />);
    expect(frames.size).toBe(1);
    advanceFrame(400);
    expect(context.drawImage).toHaveBeenCalledTimes(2);
    const expected = calculateGarmentGeometry(recoveredPose, { width: 640, height: 480 }, { width: 200, height: 160 }, GARMENTS["studio-tee"])!;
    expect(context.translate).toHaveBeenLastCalledWith(expected.anchorX, expected.anchorY);
    expect(frames.size).toBe(1);
  });

  it("uses the current tint and recalculates geometry after a canvas resize", async () => {
    const { context, videoRef, setBounds } = setup();
    const view = renderOverlay(videoRef);
    const canvas = view.getByTestId("garment-overlay") as HTMLCanvasElement;
    await loadAsset();
    advanceFrame(100);

    view.rerender(<GarmentOverlay videoRef={videoRef} garment={GARMENTS["studio-tee"]} color="#d4b27a" landmarks={goodPose()} state="tracking" onAssetStatus={stableAssetStatus} />);
    advanceFrame(116);
    expect(context.fillStyle).toBe("#d4b27a");

    setBounds(240, 180);
    resizeObservers[0].callback([], {} as ResizeObserver);
    expect(frames.size).toBe(1);
    advanceFrame(1000);
    expect(canvas.width).toBe(480);
    expect(canvas.height).toBe(360);
    const expected = calculateGarmentGeometry(goodPose(), { width: 640, height: 480 }, { width: 240, height: 180 }, GARMENTS["studio-tee"])!;
    const translated = context.translate.mock.calls.at(-1) as [number, number];
    expect(translated[0]).toBeCloseTo(expected.anchorX, 3);
    expect(translated[1]).toBeCloseTo(expected.anchorY, 3);
  });

  it("does not draw until the selected local asset has loaded", async () => {
    const { context, videoRef } = setup();
    const onAssetStatus = vi.fn();
    renderOverlay(videoRef, { onAssetStatus });
    expect(frames.size).toBe(0);
    images[0].trigger("error");
    await waitFor(() => expect(onAssetStatus).toHaveBeenCalledWith("error"));
    expect(frames.size).toBe(0);
    expect(context.drawImage).not.toHaveBeenCalled();
  });

  it("switches to the new asset without retaining the previous garment", async () => {
    const { context, videoRef } = setup();
    const view = renderOverlay(videoRef);
    await loadAsset();
    advanceFrame(100);
    expect(context.drawImage).toHaveBeenCalledOnce();

    view.rerender(<GarmentOverlay videoRef={videoRef} garment={GARMENTS["linen-shirt"]} color="#a9b7a2" landmarks={goodPose()} state="tracking" onAssetStatus={stableAssetStatus} />);
    expect(frames.size).toBe(0);
    expect(context.drawImage).toHaveBeenCalledOnce();
    expect(images[1].src).toBe("/garments/relaxed-linen-shirt.svg");
    act(() => images[1].trigger("load"));
    await waitFor(() => expect(frames.size).toBe(1));
    advanceFrame(200);
    expect(context.drawImage).toHaveBeenCalledTimes(2);
    expect((context.drawImage.mock.calls[1][0] as HTMLImageElement).src).toContain("relaxed-linen-shirt.svg");
  });
});
