import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { GARMENTS } from "./garmentCatalog";
import { GarmentOverlay } from "./GarmentOverlay";
import type { NormalizedLandmark } from "../pose/poseTypes";

const images: Array<{ src: string; trigger: (type: "load" | "error") => void }> = [];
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

function goodPose(): NormalizedLandmark[] {
  const points = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.9, presence: 0.9 }));
  points[11] = { x: 0.35, y: 0.3, visibility: 0.9, presence: 0.9 };
  points[12] = { x: 0.65, y: 0.32, visibility: 0.9, presence: 0.9 };
  points[23] = { x: 0.4, y: 0.65, visibility: 0.9, presence: 0.9 };
  points[24] = { x: 0.6, y: 0.65, visibility: 0.9, presence: 0.9 };
  return points;
}

describe("garment overlay canvas", () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); images.length = 0; });

  function setup() {
    vi.stubGlobal("Image", ImageMock);
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 2 });
    vi.spyOn(HTMLCanvasElement.prototype, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 200, bottom: 160, width: 200, height: 160, toJSON: () => ({}),
    });
    const context = {
      setTransform: vi.fn(), clearRect: vi.fn(), save: vi.fn(), translate: vi.fn(), rotate: vi.fn(),
      drawImage: vi.fn(), fillRect: vi.fn(), restore: vi.fn(),
      globalCompositeOperation: "source-over", globalAlpha: 1, fillStyle: "",
    };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as unknown as CanvasRenderingContext2D);
    const video = document.createElement("video");
    Object.defineProperties(video, { videoWidth: { value: 640 }, videoHeight: { value: 480 } });
    return { context, videoRef: { current: video } };
  }

  it("loads the configured local asset, sizes for DPR, and draws only after load", async () => {
    const { context, videoRef } = setup();
    const onAssetStatus = vi.fn();
    const view = render(<GarmentOverlay videoRef={videoRef} garment={GARMENTS["studio-tee"]} color="#a9b7a2" landmarks={goodPose()} state="tracking" onAssetStatus={onAssetStatus} />);
    const canvas = view.getByTestId("garment-overlay") as HTMLCanvasElement;
    expect(canvas.width).toBe(400);
    expect(canvas.height).toBe(320);
    expect(images[0].src).toBe("/garments/studio-cotton-tee.svg");
    expect(context.drawImage).not.toHaveBeenCalled();
    images[0].trigger("load");
    await waitFor(() => expect(context.drawImage).toHaveBeenCalledOnce());
    expect(context.fillRect).toHaveBeenCalledOnce();
    expect(context.fillStyle).toBe("#a9b7a2");
    expect(onAssetStatus).toHaveBeenCalledWith("ready");
  });

  it("switches the displayed asset without retaining the previous garment", async () => {
    const { context, videoRef } = setup();
    const props = { videoRef, color: "#a9b7a2", landmarks: goodPose(), state: "tracking" as const, onAssetStatus: vi.fn() };
    const view = render(<GarmentOverlay {...props} garment={GARMENTS["studio-tee"]} />);
    images[0].trigger("load");
    await waitFor(() => expect(context.drawImage).toHaveBeenCalled());
    context.drawImage.mockClear();
    view.rerender(<GarmentOverlay {...props} garment={GARMENTS["linen-shirt"]} />);
    expect(context.drawImage).not.toHaveBeenCalled();
    expect(images[1].src).toBe("/garments/relaxed-linen-shirt.svg");
    images[1].trigger("load");
    await waitFor(() => expect(context.drawImage).toHaveBeenCalledOnce());
    expect((context.drawImage.mock.calls[0][0] as HTMLImageElement).src).toContain("relaxed-linen-shirt.svg");
  });

  it("reports asset failures and keeps the canvas clear", async () => {
    const { context, videoRef } = setup();
    const onAssetStatus = vi.fn();
    render(<GarmentOverlay videoRef={videoRef} garment={GARMENTS["studio-tee"]} color="#a9b7a2" landmarks={goodPose()} state="tracking" onAssetStatus={onAssetStatus} />);
    images[0].trigger("error");
    await waitFor(() => expect(onAssetStatus).toHaveBeenCalledWith("error"));
    expect(context.drawImage).not.toHaveBeenCalled();
  });

  it.each(["no_pose", "low_confidence", "loading"] as const)("does not draw while tracking is %s", async (state) => {
    const { context, videoRef } = setup();
    render(<GarmentOverlay videoRef={videoRef} garment={GARMENTS["studio-tee"]} color="#a9b7a2" landmarks={null} state={state} onAssetStatus={vi.fn()} />);
    images[0].trigger("load");
    await waitFor(() => expect(context.clearRect).toHaveBeenCalled());
    expect(context.drawImage).not.toHaveBeenCalled();
  });
});
