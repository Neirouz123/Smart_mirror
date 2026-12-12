import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useRef } from "react";
import { useCamera } from "./useCamera";

function CameraHarness() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const camera = useCamera(videoRef);
  return <section><video ref={videoRef} aria-label="preview" /><output>{camera.status}</output>{camera.message && <p role="alert">{camera.message}</p>}<button type="button" onClick={() => void camera.start()} disabled={camera.status === "starting"}>Start</button><button type="button" onClick={camera.stop}>Stop</button></section>;
}

function makeStream() {
  const listeners = new Map<string, () => void>();
  const track = {
    stop: vi.fn(),
    addEventListener: vi.fn((event: string, callback: () => void) => listeners.set(event, callback)),
    end: () => listeners.get("ended")?.(),
  };
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream;
  return { stream, track };
}

function setVisibility(value: DocumentVisibilityState) {
  const original = Object.getOwnPropertyDescriptor(document, "visibilityState");
  Object.defineProperty(document, "visibilityState", { configurable: true, value });
  return () => original ? Object.defineProperty(document, "visibilityState", original) : Reflect.deleteProperty(document, "visibilityState");
}

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("camera lifecycle", () => {
  it("reports unavailable media devices", async () => {
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: undefined });
    render(<CameraHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("unavailable");
    expect(screen.getByText("error")).toBeInTheDocument();
  });

  it("reports a camera already in use", async () => {
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: vi.fn().mockRejectedValue(new DOMException("busy", "NotReadableError")) } });
    render(<CameraHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("busy or unavailable");
  });

  it("reports a camera device that is not present", async () => {
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: vi.fn().mockRejectedValue(new DOMException("missing", "NotFoundError")) } });
    render(<CameraHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No camera was found");
  });

  it("keeps repeated starts single-flight while permission is pending", async () => {
    let resolve!: (stream: MediaStream) => void;
    const getUserMedia = vi.fn(() => new Promise<MediaStream>((done) => { resolve = done; }));
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    const { stream } = makeStream();
    render(<CameraHarness />);
    const start = screen.getByRole("button", { name: "Start" });
    fireEvent.click(start);
    fireEvent.click(start);
    expect(getUserMedia).toHaveBeenCalledOnce();
    resolve(stream);
    await waitFor(() => expect(screen.getByText("active")).toBeInTheDocument());
  });

  it("releases active tracks once when hidden and waits for an explicit restart", async () => {
    const visibilityRestore = setVisibility("visible");
    const { stream, track } = makeStream();
    const getUserMedia = vi.fn().mockResolvedValue(stream);
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    render(<CameraHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await waitFor(() => expect(screen.getByText("active")).toBeInTheDocument());
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    fireEvent(document, new Event("visibilitychange"));
    expect(screen.getByText("off")).toBeInTheDocument();
    expect(track.stop).toHaveBeenCalledOnce();
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    fireEvent(document, new Event("visibilitychange"));
    expect(getUserMedia).toHaveBeenCalledOnce();
    visibilityRestore();
  });

  it("does not stop an already released stream twice if play rejects after a hidden-tab stop", async () => {
    const visibilityRestore = setVisibility("visible");
    const { stream, track } = makeStream();
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: vi.fn().mockResolvedValue(stream) } });
    let rejectPlay!: (error: DOMException) => void;
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => new Promise<void>((_resolve, reject) => { rejectPlay = reject; }));
    render(<CameraHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await waitFor(() => expect(play).toHaveBeenCalledOnce());
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    fireEvent(document, new Event("visibilitychange"));
    rejectPlay(new DOMException("interrupted", "AbortError"));
    await waitFor(() => expect(screen.getByText("off")).toBeInTheDocument());
    expect(track.stop).toHaveBeenCalledOnce();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    visibilityRestore();
  });

  it("stops a stream returned after the tab was hidden while permission was pending", async () => {
    const visibilityRestore = setVisibility("visible");
    let resolve!: (stream: MediaStream) => void;
    const getUserMedia = vi.fn(() => new Promise<MediaStream>((done) => { resolve = done; }));
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });
    const { stream, track } = makeStream();
    render(<CameraHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    fireEvent(document, new Event("visibilitychange"));
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    fireEvent(document, new Event("visibilitychange"));
    resolve(stream);
    await waitFor(() => expect(screen.getByText("off")).toBeInTheDocument());
    expect(track.stop).toHaveBeenCalledOnce();
    expect(getUserMedia).toHaveBeenCalledOnce();
    visibilityRestore();
  });

  it("cleans up an active stream exactly once on unmount", async () => {
    const { stream, track } = makeStream();
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: vi.fn().mockResolvedValue(stream) } });
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    const view = render(<CameraHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await waitFor(() => expect(screen.getByText("active")).toBeInTheDocument());
    view.unmount();
    expect(track.stop).toHaveBeenCalledOnce();
  });

  it("does not stop an active stream twice when stopped before unmount", async () => {
    const { stream, track } = makeStream();
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: vi.fn().mockResolvedValue(stream) } });
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    const view = render(<CameraHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await waitFor(() => expect(screen.getByText("active")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    view.unmount();
    expect(track.stop).toHaveBeenCalledOnce();
  });

  it("clears the preview and reports an unexpectedly ended track", async () => {
    const { stream, track } = makeStream();
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: vi.fn().mockResolvedValue(stream) } });
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    render(<CameraHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await waitFor(() => expect(screen.getByText("active")).toBeInTheDocument());
    track.end();
    expect(await screen.findByRole("alert")).toHaveTextContent("Camera disconnected");
    expect((screen.getByLabelText("preview") as HTMLVideoElement).srcObject).toBeNull();
  });
});
