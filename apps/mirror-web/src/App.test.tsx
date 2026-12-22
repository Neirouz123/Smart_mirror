import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "./App";

const tracks: Array<{ stop: ReturnType<typeof vi.fn>; dispatch: (name: string) => void }> = [];
class MockSocket {
  static instances: MockSocket[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((message: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  readyState = 1;
  constructor() { MockSocket.instances.push(this); queueMicrotask(() => this.onopen?.()); }
  close() { if (this.readyState === 3) return; this.readyState = 3; this.onclose?.(); }
  emit(event: unknown) { this.onmessage?.({ data: JSON.stringify(event) }); }
}
function streamMock() {
  const listeners = new Map<string, () => void>();
  const track = {
    stop: vi.fn(),
    addEventListener: vi.fn((name: string, callback: () => void) => listeners.set(name, callback)),
    dispatch: (name: string) => listeners.get(name)?.(),
  };
  tracks.push(track);
  return { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream;
}

function renderActiveApp() {
  const view = render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "Start fitting" }));
  return view;
}

class ReadyWorkerMock extends EventTarget {
  static instances: ReadyWorkerMock[] = [];
  terminate = vi.fn();
  constructor() { super(); ReadyWorkerMock.instances.push(this); }
  postMessage(message: unknown) {
    const type = (message as { type?: string }).type;
    if (type === "init") queueMicrotask(() => this.dispatchEvent(new MessageEvent("message", { data: { type: "ready" } })));
    if (type === "dispose") queueMicrotask(() => this.dispatchEvent(new MessageEvent("message", { data: { type: "disposed" } })));
  }
}

describe("SmartFit customer experience", () => {
  beforeEach(() => {
    tracks.length = 0;
    MockSocket.instances.length = 0;
    vi.stubGlobal("WebSocket", MockSocket);
    vi.stubGlobal("fetch", vi.fn().mockImplementation((url: string, options?: RequestInit) => Promise.resolve({
      ok: true,
      json: async () => {
        if (url === "/api/health") return { status: "healthy" };
        if (String(url).includes("/assistance/requests")) {
          const sessionId = typeof options?.body === "string" ? JSON.parse(options.body).session_id : "fit-test";
          return { event: { id: "assist-test-1", session_id: sessionId ?? "fit-test", created_at: "2026-12-22T12:00:00Z", status: String(url).endsWith("/cancel") ? "cancelled" : "pending" } };
        }
        return { accepted: true, duplicate: false };
      },
    })));
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: vi.fn().mockImplementation(async () => streamMock()) } });
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it("renders catalog and the empty cart", () => {
    renderActiveApp();
    expect(screen.getByRole("heading", { name: "Find your fit." })).toBeInTheDocument();
    expect(within(screen.getByLabelText("Products")).getByRole("button", { name: /Relaxed linen shirt/ })).toBeInTheDocument();
    expect(screen.getByText("Your bag is waiting for something good.")).toBeInTheDocument();
  });

  it("starts from idle and clears cart and customer state when the fitting ends", async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(screen.getByRole("heading", { name: "Ready when you are." })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add to bag/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Start fitting" }));
    await user.click(screen.getByRole("button", { name: /Add to bag/ }));
    expect(screen.getByLabelText("1 items in bag")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "End fitting" }));
    expect(screen.getByRole("heading", { name: "Ready when you are." })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Start fitting" }));
    expect(screen.getByLabelText("0 items in bag")).toBeInTheDocument();
    expect(screen.getByText("Your bag is waiting for something good.")).toBeInTheDocument();
  });

  it("allows a multi-category outfit, replaces same-category pieces, and adds recommendations", async () => {
    const user = userEvent.setup();
    renderActiveApp();
    await user.click(screen.getByRole("button", { name: "Add to outfit" }));
    await user.click(screen.getByRole("button", { name: "Bottoms" }));
    await user.click(screen.getByRole("button", { name: /Everyday wide trouser/ }));
    await user.click(screen.getByRole("button", { name: "Add to outfit" }));
    expect(screen.getByLabelText("Current outfit")).toHaveTextContent("Relaxed linen shirt");
    expect(screen.getByLabelText("Current outfit")).toHaveTextContent("Everyday wide trouser");
    await user.click(screen.getByRole("button", { name: "Tops" }));
    await user.click(screen.getByRole("button", { name: /Studio cotton tee/ }));
    await user.click(screen.getByRole("button", { name: "Replace outfit piece" }));
    expect(screen.getByLabelText("Current outfit")).not.toHaveTextContent("Relaxed linen shirt");
    expect(screen.getByLabelText("Current outfit")).toHaveTextContent("Studio cotton tee");
    expect(screen.getByLabelText("Current outfit")).toHaveTextContent("Everyday wide trouser");
    await user.click(screen.getByRole("button", { name: "Add piece" }));
    expect(screen.getByLabelText("Current outfit")).toHaveTextContent("Utility overshirt");
  });

  it("sends an assistance event that includes the active session and prevents a second pending request", async () => {
    const user = userEvent.setup();
    renderActiveApp();
    const sessionId = screen.getByText(/FITTING · fit-/).getAttribute("data-session-id");
    await user.click(screen.getByRole("button", { name: "Request assistance" }));
    expect(await screen.findByText("Your request has been sent to the local staff demo feed.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel request" })).toBeInTheDocument();
    const requestCall = vi.mocked(fetch).mock.calls.find(([url]) => url === "/api/dev/assistance/requests");
    expect(JSON.parse(String(requestCall?.[1]?.body)).session_id).toBe(sessionId);
    await user.click(screen.getByRole("button", { name: "Cancel request" }));
    expect(await screen.findByText("Assistance request cancelled.")).toBeInTheDocument();
  });

  it("shows an inactivity warning, extends the session, and resets when the timeout expires", () => {
    vi.useFakeTimers();
    vi.stubEnv("VITE_SESSION_TIMEOUT_MS", "10000");
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Start fitting" }));
    act(() => { vi.advanceTimersByTime(9000); });
    expect(screen.getByRole("alert")).toHaveTextContent("Your fitting will reset in 1s");
    fireEvent.click(screen.getByRole("button", { name: "Continue fitting" }));
    act(() => { vi.advanceTimersByTime(9000); });
    expect(screen.getByRole("alert")).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(1000); });
    expect(screen.getByRole("heading", { name: "Ready when you are." })).toBeInTheDocument();
  });

  it("ends the session by unmounting camera and pose resources", async () => {
    ReadyWorkerMock.instances.length = 0;
    vi.stubGlobal("Worker", ReadyWorkerMock);
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const user = userEvent.setup();
    renderActiveApp();
    await user.click(screen.getByRole("button", { name: /Start camera/ }));
    await waitFor(() => expect(screen.getByText("Camera is on")).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: "Start pose tracking" }));
    await waitFor(() => expect(screen.getByText("Pose model ready. Step into view.")).toBeInTheDocument());
    const worker = ReadyWorkerMock.instances[0];
    await user.click(screen.getByRole("button", { name: "End fitting" }));
    expect(tracks[0].stop).toHaveBeenCalledOnce();
    await waitFor(() => expect(worker.terminate).toHaveBeenCalledOnce());
  });

  it("selects mapped RFID variants and keeps cart independent from tag loss", async () => {
    renderActiveApp();
    await screen.findByText("RFID demo simulator · connected");
    MockSocket.instances[0].emit({ event_type: "rfid.tag_detected", event_id: "evt-1", reader_id: "demo-reader-01", tag_id: "DEMO-TAG-TEE-SAGE-M", sequence: 1, occurred_at: "2026-12-22T12:00:00Z" });
    expect(await screen.findByRole("heading", { name: "Studio cotton tee" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Size" })).toHaveValue("M");
    await userEvent.setup().click(screen.getByRole("button", { name: /Add to bag/ }));
    MockSocket.instances[0].emit({ event_type: "rfid.tag_lost", event_id: "evt-2", reader_id: "demo-reader-01", tag_id: "DEMO-TAG-TEE-SAGE-M", sequence: 2, occurred_at: "2026-12-22T12:00:01Z" });
    expect(screen.getByText("Sage · Size M")).toBeInTheDocument();
    expect(screen.getByLabelText("1 items in bag")).toBeInTheDocument();
  });

  it("preserves cart contents and touchscreen selection through tag loss and simulator reconnect", async () => {
    const user = userEvent.setup();
    renderActiveApp();
    await screen.findByText("RFID demo simulator · connected");
    MockSocket.instances[0].emit({ event_type: "rfid.tag_detected", event_id: "flow-detect", reader_id: "demo-reader-01", tag_id: "DEMO-TAG-TEE-SAGE-M", sequence: 1, occurred_at: "2026-12-22T12:00:00Z" });
    expect(await screen.findByRole("heading", { name: "Studio cotton tee" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Add to bag/ }));

    MockSocket.instances[0].emit({ event_type: "rfid.tag_lost", event_id: "flow-loss", reader_id: "demo-reader-01", tag_id: "DEMO-TAG-TEE-SAGE-M", sequence: 2, occurred_at: "2026-12-22T12:00:01Z" });
    expect(screen.getByLabelText("1 items in bag")).toBeInTheDocument();
    expect(screen.getByText("Sage · Size M")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Bottoms" }));
    await user.click(screen.getByRole("button", { name: /Everyday wide trouser/ }));
    expect(screen.getByRole("heading", { name: "Everyday wide trouser" })).toBeInTheDocument();
    expect(screen.getByText("Touchscreen selection active.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Disconnect simulator" }));
    expect(await screen.findByText("RFID demo simulator · disconnected")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reconnect simulator" }));
    expect(await screen.findByText("RFID demo simulator · connected")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Everyday wide trouser" })).toBeInTheDocument();
    expect(screen.getByText("Touchscreen selection active.")).toBeInTheDocument();
    expect(screen.getAllByText("Sage · Size M")).toHaveLength(2);
    expect(screen.getByLabelText("1 items in bag")).toBeInTheDocument();
  });

  it("keeps touchscreen selection after stale tag loss and reports unknown tags", async () => {
    const user = userEvent.setup(); renderActiveApp();
    await screen.findByText("RFID demo simulator · connected");
    MockSocket.instances[0].emit({ event_type: "rfid.tag_detected", event_id: "evt-3", reader_id: "demo-reader-01", tag_id: "DEMO-TAG-LINEN-OAT-M", sequence: 1, occurred_at: "2026-12-22T12:00:00Z" });
    await user.click(screen.getByRole("button", { name: /Studio cotton tee/ }));
    MockSocket.instances[0].emit({ event_type: "rfid.tag_lost", event_id: "evt-4", reader_id: "demo-reader-01", tag_id: "DEMO-TAG-LINEN-OAT-M", sequence: 2, occurred_at: "2026-12-22T12:00:01Z" });
    expect(screen.getByRole("heading", { name: "Studio cotton tee" })).toBeInTheDocument();
    expect(screen.getByText("Touchscreen selection active.")).toBeInTheDocument();
    MockSocket.instances[0].emit({ event_type: "rfid.tag_detected", event_id: "evt-5", reader_id: "demo-reader-01", tag_id: "DEMO-UNKNOWN", sequence: 3, occurred_at: new Date(Date.now() + 1000).toISOString() });
    expect(await screen.findByText("Unrecognized demo tag. Please select an item manually.")).toBeInTheDocument();
  });

  it("orders equal-timestamp reads by sequence and ignores stale loss and detection events", async () => {
    renderActiveApp();
    await screen.findByText("RFID demo simulator · connected");
    MockSocket.instances[0].emit({ event_type: "rfid.tag_detected", event_id: "order-10", reader_id: "demo-reader-01", tag_id: "DEMO-TAG-LINEN-OAT-M", sequence: 10, occurred_at: "2026-12-22T12:00:00Z" });
    MockSocket.instances[0].emit({ event_type: "rfid.tag_detected", event_id: "order-12", reader_id: "demo-reader-01", tag_id: "DEMO-TAG-TEE-SAGE-M", sequence: 12, occurred_at: "2026-12-22T12:00:00Z" });
    expect(await screen.findByRole("heading", { name: "Studio cotton tee" })).toBeInTheDocument();
    MockSocket.instances[0].emit({ event_type: "rfid.tag_lost", event_id: "stale-loss-11", reader_id: "demo-reader-01", tag_id: "DEMO-TAG-LINEN-OAT-M", sequence: 11, occurred_at: "2026-12-22T12:01:00Z" });
    MockSocket.instances[0].emit({ event_type: "rfid.tag_detected", event_id: "stale-detect-9", reader_id: "demo-reader-01", tag_id: "DEMO-TAG-LINEN-OAT-M", sequence: 9, occurred_at: "2026-12-22T12:02:00Z" });
    MockSocket.instances[0].emit({ event_type: "rfid.tag_detected", event_id: "order-12", reader_id: "demo-reader-01", tag_id: "DEMO-TAG-LINEN-OAT-M", sequence: 13, occurred_at: "2026-12-22T12:03:00Z" });
    expect(screen.getByRole("heading", { name: "Studio cotton tee" })).toBeInTheDocument();
    expect(screen.getByText("Detected Studio cotton tee · Sage, size M.")).toBeInTheDocument();
  });

  it("does not let a delayed RFID detection override a newer touchscreen choice", async () => {
    const user = userEvent.setup();
    renderActiveApp();
    await screen.findByText("RFID demo simulator · connected");
    MockSocket.instances[0].emit({ event_type: "rfid.tag_detected", event_id: "touch-first", reader_id: "demo-reader-01", tag_id: "DEMO-TAG-LINEN-OAT-M", sequence: 1, occurred_at: new Date(Date.now() + 1000).toISOString() });
    expect(await screen.findByRole("heading", { name: "Relaxed linen shirt" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Bottoms" }));
    await user.click(screen.getByRole("button", { name: /Everyday wide trouser/ }));
    MockSocket.instances[0].emit({ event_type: "rfid.tag_detected", event_id: "delayed-rfid", reader_id: "demo-reader-01", tag_id: "DEMO-TAG-TEE-SAGE-M", sequence: 2, occurred_at: "2026-12-22T12:00:00Z" });
    expect(screen.getByRole("heading", { name: "Everyday wide trouser" })).toBeInTheDocument();
  });

  it("exposes simulator disconnect and reconnect controls without blocking the catalog", async () => {
    const user = userEvent.setup(); renderActiveApp();
    await screen.findByText("RFID demo simulator · connected");
    await user.click(screen.getByRole("button", { name: /Add to bag/ }));
    await user.click(screen.getByRole("button", { name: "Disconnect simulator" }));
    expect(await screen.findByText("RFID demo simulator · disconnected")).toBeInTheDocument();
    expect(within(screen.getByLabelText("Products")).getByRole("button", { name: /Relaxed linen shirt/ })).toBeInTheDocument();
    expect(screen.getByLabelText("1 items in bag")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reconnect simulator" }));
    expect(await screen.findByText("RFID demo simulator · connected")).toBeInTheDocument();
  });

  it("simulator controls emit the normalized detected and lost events", async () => {
    const user = userEvent.setup(); renderActiveApp();
    await screen.findByText("RFID demo simulator · connected");
    await user.click(screen.getByRole("button", { name: "Detect tag" }));
    await waitFor(() => expect(fetch).toHaveBeenCalledWith("/api/dev/rfid/events", expect.objectContaining({ method: "POST" })));
    const detectCall = vi.mocked(fetch).mock.calls.find(([url]) => url === "/api/dev/rfid/events");
    const detectPayload = JSON.parse(String(detectCall?.[1]?.body));
    expect(detectPayload).toMatchObject({ event_type: "rfid.tag_detected", tag_id: "DEMO-TAG-LINEN-OAT-M" });
    expect(detectPayload.reader_id).toMatch(/^demo-reader-01-/);
    expect(detectPayload.sequence).toBe(1);
    expect(detectPayload.occurred_at).toMatch(/Z$/);
    MockSocket.instances[0].emit(detectPayload);
    await user.click(screen.getByRole("button", { name: "Remove active tag" }));
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.filter(([url]) => url === "/api/dev/rfid/events")).toHaveLength(2));
    const lossCall = vi.mocked(fetch).mock.calls.filter(([url]) => url === "/api/dev/rfid/events")[1];
    expect(JSON.parse(String(lossCall[1]?.body))).toMatchObject({ event_type: "rfid.tag_lost", tag_id: "DEMO-TAG-LINEN-OAT-M", sequence: 2 });
  });

  it("shows the health service as offline when its request fails", async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError("offline"));
    renderActiveApp();
    await waitFor(() => expect(document.querySelector(".system-status")).toHaveTextContent("offline"));
  });

  it("filters by category and updates product details", async () => {
    const user = userEvent.setup(); renderActiveApp();
    await user.click(screen.getByRole("button", { name: "Bottoms" }));
    expect(screen.getByRole("button", { name: /Everyday wide trouser/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Relaxed linen shirt/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Everyday wide trouser/ }));
    expect(screen.getByRole("heading", { name: "Everyday wide trouser" })).toBeInTheDocument();
  });

  it("updates color and size and adds the selected variant", async () => {
    const user = userEvent.setup(); renderActiveApp();
    await user.click(screen.getByRole("button", { name: /Studio cotton tee/ }));
    await user.click(screen.getByRole("button", { name: /Sage/ }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Size" }), "L");
    expect(screen.getByRole("combobox", { name: "Size" })).toHaveValue("L");
    await user.click(screen.getByRole("button", { name: /Add to bag/ }));
    expect(screen.getByText("Sage · Size L")).toBeInTheDocument();
    expect(within(screen.getByLabelText("Shopping bag").querySelector(".bag-total") as HTMLElement).getByText("$38.00")).toBeInTheDocument();
  });

  it("disables sold-out sizes and adds repeated variants as quantity", async () => {
    const user = userEvent.setup(); renderActiveApp();
    const size = screen.getByRole("combobox", { name: "Size" });
    expect(size.querySelector('option[value="XS"]')).toBeDisabled();
    await user.click(screen.getByRole("button", { name: /Add to bag/ }));
    await user.click(screen.getByRole("button", { name: /Add to bag/ }));
    expect(screen.getByText("2", { selector: ".quantity-control span" })).toBeInTheDocument();
    expect(within(screen.getByLabelText("Shopping bag").querySelector(".bag-total") as HTMLElement).getByText("$136.00")).toBeInTheDocument();
  });

  it("edits quantities without going below one and removes cart lines", async () => {
    const user = userEvent.setup(); renderActiveApp();
    await user.click(screen.getByRole("button", { name: /Add to bag/ }));
    await user.click(screen.getByRole("button", { name: "Increase quantity" }));
    expect(screen.getByText("2", { selector: ".quantity-control span" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Decrease quantity" }));
    expect(screen.getByText("1", { selector: ".quantity-control span" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Remove Relaxed linen shirt" }));
    expect(screen.getByText("Your bag is waiting for something good.")).toBeInTheDocument();
  });

  it("starts and stops the camera, releasing its track", async () => {
    const user = userEvent.setup(); renderActiveApp();
    await user.click(screen.getByRole("button", { name: /Start camera/ }));
    await waitFor(() => expect(screen.getByText("Camera is on")).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: /Stop camera/ }));
    expect(tracks[0].stop).toHaveBeenCalledOnce();
  });

  it("reports permission denial with a retry control", async () => {
    vi.mocked(navigator.mediaDevices.getUserMedia).mockRejectedValueOnce(new DOMException("denied", "NotAllowedError"));
    const user = userEvent.setup(); renderActiveApp();
    await user.click(screen.getByRole("button", { name: /Start camera/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Camera permission was blocked");
    expect(screen.getByRole("button", { name: /Try camera again/ })).toBeEnabled();
  });

  it("handles a disconnected camera and clears the preview", async () => {
    const user = userEvent.setup(); const view = renderActiveApp();
    await user.click(screen.getByRole("button", { name: /Start camera/ }));
    await waitFor(() => expect(tracks).toHaveLength(1));
    tracks[0].dispatch("ended");
    expect(await screen.findByRole("alert")).toHaveTextContent("Camera disconnected");
    expect((screen.getByLabelText("Mirrored live camera preview") as HTMLVideoElement).srcObject).toBeNull();
    view.unmount();
  });

  it("switches garments and unsupported products without restarting camera or pose worker", async () => {
    ReadyWorkerMock.instances.length = 0;
    vi.stubGlobal("Worker", ReadyWorkerMock);
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const user = userEvent.setup();
    renderActiveApp();
    await user.click(screen.getByRole("button", { name: /Start camera/ }));
    await waitFor(() => expect(screen.getByText("Camera is on")).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: "Start pose tracking" }));
    await waitFor(() => expect(screen.getByText("Pose model ready. Step into view.")).toBeInTheDocument());
    expect(ReadyWorkerMock.instances).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: /Add to bag/ }));
    await user.click(screen.getByRole("button", { name: /Studio cotton tee/ }));
    expect(screen.getByRole("heading", { name: "Studio cotton tee" })).toBeInTheDocument();
    expect(ReadyWorkerMock.instances).toHaveLength(1);
    expect(screen.getByText("Camera is on")).toBeInTheDocument();
    expect(screen.getByLabelText("1 items in bag")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Bottoms" }));
    await user.click(screen.getByRole("button", { name: /Everyday wide trouser/ }));
    expect(screen.getByRole("heading", { name: "Everyday wide trouser" })).toBeInTheDocument();
    expect(screen.getByTestId("try-on-status")).toHaveTextContent("not available");
    expect(ReadyWorkerMock.instances).toHaveLength(1);
    expect(tracks[0].stop).not.toHaveBeenCalled();
  });
});

