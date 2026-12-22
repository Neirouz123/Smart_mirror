import { useEffect, useRef, useState } from "react";
import type { Product, ProductVariant } from "./catalog";
import { products, STORE_CURRENCY } from "./catalog";
import { addCartLine, calculateCartSubtotal, changeCartQuantity, type CartLine } from "./cart";
import { useCamera } from "./useCamera";
import { PoseOverlay } from "./features/pose/PoseOverlay";
import { PoseDiagnostics } from "./features/pose/PoseDiagnostics";
import { usePoseTracking } from "./features/pose/usePoseTracking";
import { getGarmentConfig } from "./features/garments/garmentCatalog";
import { GarmentOverlay, type GarmentAssetStatus } from "./features/garments/GarmentOverlay";
import { useRfidEvents } from "./features/rfid/useRfidEvents";
import { createDemoEvent, DEMO_READER_ID, type RfidEvent } from "./features/rfid/rfidContract";
import { DEMO_TAG_MAPPINGS, resolveDemoTag } from "./features/rfid/tagMapping";
import { requestAssistance, type AssistanceEvent } from "./features/session/assistanceClient";
import { createFittingSession, recommendProducts, removeOutfitPiece, putOutfitPiece, sessionTimeoutMs, type FittingSession, type OutfitPiece } from "./features/session/sessionDomain";

type ApiStatus = "checking" | "online" | "offline";
type CategoryFilter = "all" | Product["category"];
const categories: Array<{ id: CategoryFilter; label: string }> = [
  { id: "all", label: "All pieces" }, { id: "tops", label: "Tops" },
  { id: "bottoms", label: "Bottoms" }, { id: "outerwear", label: "Outerwear" },
];
const currency = (amount: number, code: string) => new Intl.NumberFormat("en-US", { style: "currency", currency: code }).format(amount);

export default function App() {
  const [session, setSession] = useState<FittingSession | null>(null);
  if (!session) {
    return <main className="app-shell idle-shell">
      <header className="topbar"><a className="brand" href="/" aria-label="SmartFit home"><span className="brand-mark">S</span><span>smartfit<span className="brand-light">.mirror</span></span></a><span className="room-label">FITTING ROOM 01 · READY</span></header>
      <section className="idle-card" aria-labelledby="idle-title"><p className="eyebrow">YOUR PRIVATE FITTING ROOM</p><h1 id="idle-title">Ready when you are.</h1><p>Start a fitting to browse the collection, build an outfit, and save your picks to a session bag.</p><button className="camera-button" type="button" onClick={() => setSession(createFittingSession())}>Start fitting<span aria-hidden="true">→</span></button></section>
      <footer className="footer"><span>SMARTFIT · A BETTER WAY TO FIND YOUR FIT</span><span>LOCAL DEVELOPMENT BUILD 0.3.0</span></footer>
    </main>;
  }
  return <ActiveFittingSession key={session.id} session={session} onEnd={() => setSession(null)} />;
}

function ActiveFittingSession({ session, onEnd }: { session: FittingSession; onEnd: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const camera = useCamera(videoRef);
  const pose = usePoseTracking(videoRef, camera.status === "active");
  const [apiStatus, setApiStatus] = useState<ApiStatus>("checking");
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [selectedProductId, setSelectedProductId] = useState(products[0].id);
  const [selectedVariantId, setSelectedVariantId] = useState(products[0].variants.find((variant) => variant.stock > 0)?.id ?? products[0].variants[0].id);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [outfit, setOutfit] = useState<OutfitPiece[]>([]);
  const [assistance, setAssistance] = useState<AssistanceEvent | null>(null);
  const [assistanceBusy, setAssistanceBusy] = useState(false);
  const [assistanceFeedback, setAssistanceFeedback] = useState("");
  const [secondsRemaining, setSecondsRemaining] = useState(() => Math.ceil(sessionTimeoutMs(import.meta.env.VITE_SESSION_TIMEOUT_MS) / 1000));
  const sessionActive = useRef(true);
  const lastActivityAt = useRef(Date.now());
  const lastManualSelectionAt = useRef(-Infinity);
  const [feedback, setFeedback] = useState("");
  const [garmentAssetStatus, setGarmentAssetStatus] = useState<GarmentAssetStatus>("loading");
  const selectionSource = useRef<{ kind: "touch" } | { kind: "rfid"; readerId: string; tagId: string }>({ kind: "touch" });
  const activeRfidTag = useRef<{ readerId: string; tagId: string } | null>(null);
  const latestRfidTimestamp = useRef(-Infinity);
  const latestReaderId = useRef<string | null>(null);
  const latestSequenceByReader = useRef(new Map<string, number>());
  const demoSequence = useRef(0);
  const handledEventIds = useRef(new Set<string>());
  const [activeDemoTag, setActiveDemoTag] = useState("");
  const [demoReaderId] = useState(() => `${DEMO_READER_ID}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`}`);
  const [demoTagId, setDemoTagId] = useState(DEMO_TAG_MAPPINGS[0].tagId);
  const [rfidFeedback, setRfidFeedback] = useState("No active RFID tag.");

  useEffect(() => {
    const timeout = sessionTimeoutMs(import.meta.env.VITE_SESSION_TIMEOUT_MS);
    const recordActivity = () => { lastActivityAt.current = Date.now(); };
    document.addEventListener("pointerdown", recordActivity);
    document.addEventListener("keydown", recordActivity);
    document.addEventListener("input", recordActivity);
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((timeout - (Date.now() - lastActivityAt.current)) / 1000));
      setSecondsRemaining(remaining);
      if (remaining === 0 && sessionActive.current) {
        sessionActive.current = false;
        onEnd();
      }
    }, 1000);
    return () => {
      sessionActive.current = false;
      window.clearInterval(timer);
      document.removeEventListener("pointerdown", recordActivity);
      document.removeEventListener("keydown", recordActivity);
      document.removeEventListener("input", recordActivity);
    };
  }, [onEnd]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/health", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("API is unavailable");
        const result: unknown = await response.json();
        if (!result || typeof result !== "object" || !("status" in result) || result.status !== "healthy") throw new Error("Invalid health response");
        setApiStatus("online");
      })
      .catch((error: unknown) => {
        if (!(error instanceof Error && error.name === "AbortError")) setApiStatus("offline");
      });
    return () => controller.abort();
  }, []);

  const handleRfidEvent = (event: RfidEvent) => {
    if (handledEventIds.current.has(event.event_id)) return;
    handledEventIds.current.add(event.event_id);
    if (handledEventIds.current.size > 512) {
      const oldest = handledEventIds.current.values().next().value;
      if (oldest) handledEventIds.current.delete(oldest);
    }
    const timestamp = Date.parse(event.occurred_at);
    const lastSequence = latestSequenceByReader.current.get(event.reader_id);
    if (lastSequence !== undefined && event.sequence <= lastSequence) return;
    if (latestReaderId.current !== null && latestReaderId.current !== event.reader_id && timestamp < latestRfidTimestamp.current) return;
    latestSequenceByReader.current.set(event.reader_id, event.sequence);
    latestReaderId.current = event.reader_id;
    latestRfidTimestamp.current = Math.max(latestRfidTimestamp.current, timestamp);
    if (event.event_type === "rfid.tag_detected") {
      if (selectionSource.current.kind === "touch" && timestamp <= lastManualSelectionAt.current) return;
      lastActivityAt.current = Date.now();
      setActiveDemoTag(event.tag_id);
      if (activeRfidTag.current?.readerId === event.reader_id && activeRfidTag.current.tagId === event.tag_id) return;
      activeRfidTag.current = { readerId: event.reader_id, tagId: event.tag_id };
      const resolved = resolveDemoTag(event.tag_id);
      if (!resolved) {
        setRfidFeedback("Unrecognized demo tag. Please select an item manually.");
        return;
      }
      selectionSource.current = { kind: "rfid", readerId: event.reader_id, tagId: event.tag_id };
      setCategory(resolved.product.category);
      setSelectedProductId(resolved.product.id);
      setSelectedVariantId(resolved.variant.id);
      setOutfit((current) => putOutfitPiece(current, resolved.product, resolved.variant));
      setFeedback("");
      setRfidFeedback(`Detected ${resolved.product.name} · ${resolved.variant.colorName}, size ${resolved.variant.size}.`);
      return;
    }
    lastActivityAt.current = Date.now();
    setActiveDemoTag((current) => current === event.tag_id ? "" : current);
    if (activeRfidTag.current?.readerId !== event.reader_id || activeRfidTag.current.tagId !== event.tag_id) return;
    activeRfidTag.current = null;
    if (selectionSource.current.kind === "rfid" && selectionSource.current.readerId === event.reader_id && selectionSource.current.tagId === event.tag_id) {
      selectionSource.current = { kind: "touch" };
      setSelectedProductId(products[0].id);
      setSelectedVariantId(products[0].variants.find((variant) => variant.stock > 0)?.id ?? products[0].variants[0].id);
    }
    setRfidFeedback("No active RFID tag.");
  };
  const rfid = useRfidEvents(handleRfidEvent, import.meta.env.DEV);

  const sendDemoEvent = async (event: RfidEvent) => {
    try {
      const response = await fetch("/api/dev/rfid/events", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(event),
      });
      if (!response.ok) throw new Error("Simulator API unavailable");
      const result: unknown = await response.json();
      if (result && typeof result === "object" && "stale" in result && result.stale === true) {
        setRfidFeedback("A stale RFID event was ignored.");
        return;
      }
      if (!result || typeof result !== "object" || !("accepted" in result) || result.accepted !== true) throw new Error("Invalid simulator response");
    } catch {
      setRfidFeedback("Simulator unavailable. Check that the local API is running with the demo simulator enabled.");
    }
  };
  const makeDemoEvent = (eventType: RfidEvent["event_type"], tagId: string) => {
    demoSequence.current += 1;
    return createDemoEvent(eventType, tagId, demoSequence.current, demoReaderId);
  };

  const visibleProducts = products.filter((product) => category === "all" || product.category === category);
  const selectedProduct = products.find((product) => product.id === selectedProductId) ?? products[0];
  const selectedVariant = selectedProduct.variants.find((variant) => variant.id === selectedVariantId) ?? selectedProduct.variants[0];
  const selectedGarment = getGarmentConfig(selectedProduct);
  const colorVariants = selectedProduct.variants.filter((variant) => variant.colorName === selectedVariant.colorName);
  const colors = [...new Map(selectedProduct.variants.map((variant) => [variant.color, variant])).values()];
  const subtotal = calculateCartSubtotal(cart);
  const cartCount = cart.reduce((sum, line) => sum + line.quantity, 0);

  const chooseProduct = (product: Product) => {
    lastManualSelectionAt.current = Date.now();
    selectionSource.current = { kind: "touch" };
    activeRfidTag.current = null;
    setRfidFeedback("Touchscreen selection active.");
    setSelectedProductId(product.id);
    setSelectedVariantId(product.variants.find((variant) => variant.stock > 0)?.id ?? product.variants[0].id);
    setFeedback("");
  };
  const chooseColor = (color: string) => {
    lastManualSelectionAt.current = Date.now();
    selectionSource.current = { kind: "touch" };
    activeRfidTag.current = null;
    setRfidFeedback("Touchscreen selection active.");
    const options = selectedProduct.variants.filter((variant) => variant.color === color);
    const match = options.find((variant) => variant.size === selectedVariant.size && variant.stock > 0) ?? options.find((variant) => variant.stock > 0) ?? options[0];
    if (match) setSelectedVariantId(match.id);
  };
  const chooseSize = (size: string) => {
    lastManualSelectionAt.current = Date.now();
    selectionSource.current = { kind: "touch" };
    activeRfidTag.current = null;
    setRfidFeedback("Touchscreen selection active.");
    const match = colorVariants.find((variant) => variant.size === size);
    if (match) setSelectedVariantId(match.id);
  };
  const addToBag = () => {
    if (selectedVariant.stock < 1) return;
    setCart((current) => addCartLine(current, selectedProduct, selectedVariant));
    setFeedback(selectedVariant.stock === 1 ? "Added to your bag. Only one left." : "Added to your bag.");
  };
  const updateQuantity = (line: CartLine, variant: ProductVariant, delta: number) => {
    setCart((current) => changeCartQuantity(current, line.productId, line.variantId, delta, variant.stock));
  };
  const removeLine = (line: CartLine) => setCart((current) => current.filter((item) => item.productId !== line.productId || item.variantId !== line.variantId));
  const addSelectedToOutfit = () => setOutfit((current) => putOutfitPiece(current, selectedProduct, selectedVariant));
  const endSession = () => { sessionActive.current = false; onEnd(); };
  const recommendations = recommendProducts(products, outfit, cart, selectedProduct.id);
  const requestHelp = async () => {
    if (assistanceBusy || assistance?.status === "pending") return;
    setAssistanceBusy(true);
    setAssistanceFeedback("");
    try {
      const event = await requestAssistance(session.id);
      if (sessionActive.current) {
        setAssistance(event);
        setAssistanceFeedback("Your request has been sent to the local staff demo feed.");
      }
    } catch (error) {
      if (sessionActive.current) setAssistanceFeedback(error instanceof Error ? error.message : "Assistance could not be requested while offline.");
    } finally { if (sessionActive.current) setAssistanceBusy(false); }
  };
  const cancelHelp = async () => {
    if (!assistance || assistance.status !== "pending") return;
    try {
      const response = await fetch(`/api/dev/assistance/requests/${encodeURIComponent(assistance.id)}/cancel`, { method: "POST" });
      if (!response.ok) throw new Error("The assistance service is unavailable.");
      const event: AssistanceEvent = await response.json();
      if (sessionActive.current) { setAssistance(event); setAssistanceFeedback("Assistance request cancelled."); }
    } catch (error) {
      if (sessionActive.current) setAssistanceFeedback(error instanceof Error ? error.message : "Could not cancel the request.");
    }
  };
  const continueSession = () => { lastActivityAt.current = Date.now(); setSecondsRemaining(Math.ceil(sessionTimeoutMs(import.meta.env.VITE_SESSION_TIMEOUT_MS) / 1000)); };

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="SmartFit home"><span className="brand-mark">S</span><span>smartfit<span className="brand-light">.mirror</span></span></a>
        <div className="topbar-right"><span className="session-indicator" data-session-id={session.id}><span className="live-dot" /> FITTING · {session.id.slice(0, 12)}</span><span className="system-status" aria-live="polite"><span className={"status-dot status-" + apiStatus} /> API {apiStatus}</span><button className="end-session-button" type="button" onClick={endSession}>End fitting</button></div>
      </header>
      {secondsRemaining <= 60 && <div className="timeout-warning" role="alert"><span>Your fitting will reset in {secondsRemaining}s after inactivity.</span><button type="button" onClick={continueSession}>Continue fitting</button><button type="button" onClick={endSession}>End now</button></div>}
      <div className="workspace">
        <section className="mirror-column" aria-label="Camera fitting view">
          <div className={"mirror-stage " + (camera.status === "active" ? "camera-active" : "")}>
            <video ref={videoRef} className="camera-video" autoPlay playsInline muted aria-label="Mirrored live camera preview" />
            {camera.status === "active" && pose.enabled && <>
              <GarmentOverlay videoRef={videoRef} garment={selectedGarment} color={selectedVariant.color} landmarks={pose.landmarks} state={pose.state} onAssetStatus={setGarmentAssetStatus} />
              <PoseOverlay videoRef={videoRef} landmarks={pose.landmarks} state={pose.state} />
            </>}
            {camera.status !== "active" && <div className="mirror-empty"><div className="mirror-icon"><span /><span /><span /></div><p className="empty-title">Your mirror is ready</p><p className="empty-copy">Start the camera when you are ready. Your video stays in this browser.</p></div>}
            <div className="mirror-topline"><span>SMARTFIT / MIRROR 01</span><span className="privacy-tag">PRIVATE SESSION</span></div>
            {camera.status === "active" && <div className="mirror-bottomline"><span className="live-dot" /> LIVE PREVIEW <span className="local-note">· on this device</span></div>}
          </div>
          <div className="camera-controls"><div className="camera-copy" aria-live="polite"><span className={"camera-indicator camera-" + camera.status} />{camera.status === "active" ? "Camera is on" : camera.status === "starting" ? "Connecting to camera…" : camera.status === "error" ? "Camera needs attention" : "Camera is off"}</div>
            {camera.status === "active" ? <button className="camera-button secondary" type="button" onClick={camera.stop}>Stop camera</button> : <button className="camera-button" type="button" onClick={() => void camera.start()} disabled={camera.status === "starting"}>{camera.status === "starting" ? "Starting…" : camera.status === "error" ? "Try camera again" : "Start camera"}<span aria-hidden="true">→</span></button>}
          </div>
          {camera.status === "active" && <div className="pose-controls">
            <button className="pose-toggle" type="button" aria-pressed={pose.enabled} onClick={() => pose.setEnabled(!pose.enabled)}>{pose.enabled ? pose.state === "error" ? "Stop tracking to retry" : "Stop pose tracking" : "Start pose tracking"}</button>
            <span className="pose-state" aria-live="polite">{pose.state === "loading" ? "Loading local pose model…" : pose.state === "ready" ? "Pose model ready. Step into view." : pose.state === "tracking" ? "Tracking one person locally" : pose.state === "no_pose" ? "No person detected" : pose.state === "low_confidence" ? "Pose is partly obscured" : pose.state === "error" ? "Pose tracking unavailable" : "Pose tracking is off"}</span>
          </div>}
          {pose.message && <p className="pose-error" role="alert">{pose.message}</p>}
          {camera.status === "active" && pose.enabled && <PoseDiagnostics metrics={pose.metrics} />}
          {camera.message && <p className="camera-error" role="alert">{camera.message}</p>}
          <p className="privacy-note"><span aria-hidden="true">◆</span> Camera frames are not recorded, uploaded, or stored by SmartFit.</p>
        </section>
        <aside className="shop-panel" aria-label="Browse the catalog">
          <div className="panel-heading"><div><p className="eyebrow">THE EDIT / 01</p><h1>Find your fit.</h1></div><div className="bag-count" aria-label={cartCount + " items in bag"}>BAG <span>{String(cartCount).padStart(2, "0")}</span></div></div>
          <p className="panel-intro">Explore the collection and build a look that feels like you.</p>
          <div className="category-tabs" role="group" aria-label="Product categories">{categories.map((item) => <button key={item.id} type="button" aria-pressed={category === item.id} className={category === item.id ? "active" : ""} onClick={() => setCategory(item.id)}>{item.label}</button>)}</div>
          {import.meta.env.DEV && <details className="rfid-simulator">
            <summary>RFID demo simulator · {rfid.status}</summary>
            <p className="rfid-note">Development simulator only · synthetic tags · no physical reader connected.</p>
            <div className="rfid-controls">
              <label htmlFor="demo-rfid-tag">Demo tag</label>
              <select id="demo-rfid-tag" value={demoTagId} onChange={(event) => setDemoTagId(event.target.value)}>{DEMO_TAG_MAPPINGS.map((mapping) => { const item = resolveDemoTag(mapping.tagId); return <option key={mapping.tagId} value={mapping.tagId}>{item?.product.name} · {item?.variant.colorName} / {item?.variant.size}</option>; })}</select>
              <button type="button" disabled={rfid.status !== "connected"} onClick={() => { void sendDemoEvent(makeDemoEvent("rfid.tag_detected", demoTagId)); }}>Detect tag</button>
              <button type="button" disabled={!activeDemoTag || rfid.status !== "connected"} onClick={() => { if (activeDemoTag) void sendDemoEvent(makeDemoEvent("rfid.tag_lost", activeDemoTag)); }}>Remove active tag</button>
              <button type="button" disabled={rfid.status !== "connected"} onClick={() => { void sendDemoEvent(makeDemoEvent("rfid.tag_detected", "DEMO-TAG-UNKNOWN")); }}>Detect unknown tag</button>
              {rfid.enabled ? <button type="button" onClick={rfid.disconnect}>Disconnect simulator</button> : <button type="button" onClick={rfid.reconnect}>Reconnect simulator</button>}
            </div>
            <p className="rfid-feedback" role="status">{rfidFeedback}</p>
          </details>}
          <div className="product-list" aria-label="Products">{visibleProducts.map((product) => <button className={"product-card " + (selectedProduct.id === product.id ? "selected" : "")} key={product.id} onClick={() => chooseProduct(product)} type="button" aria-pressed={selectedProduct.id === product.id}>
            <img className="product-swatch" src={product.images.thumbnail} alt="" /><span className="product-info"><span className="product-category">{product.category} · {product.variants.length} variants</span><span className="product-name">{product.name}</span><span className="product-detail">{product.description}</span></span><span className="product-price">{currency(product.price, product.currency)}</span>
          </button>)}</div>
          <section className="selected-panel" aria-label="Selected product details"><div className="selected-heading"><div><p className="eyebrow">YOUR SELECTION</p><h2>{selectedProduct.name}</h2></div><span className="selected-price">{currency(selectedProduct.price, selectedProduct.currency)}</span></div>
            <p className="active-garment-note">Active try-on garment · {outfit.some((piece) => piece.productId === selectedProduct.id) ? "in your outfit" : "not added to outfit"}</p>
            <p className="selected-description">{selectedProduct.description}</p>
            <p className="try-on-message" role="status" data-testid="try-on-status">
              {!selectedGarment ? "Virtual try-on is not available for this item yet."
                : garmentAssetStatus === "error" ? "This garment preview could not be loaded."
                  : camera.status !== "active" || !pose.enabled ? "Start the camera and pose tracking to preview this garment."
                    : pose.state === "tracking" ? garmentAssetStatus === "ready" ? "Live garment preview is on." : "Loading garment preview…"
                      : pose.state === "no_pose" || pose.state === "low_confidence" ? "Step into view so both shoulders can be tracked."
                        : pose.state === "error" ? "Pose tracking is unavailable; the garment preview is hidden."
                          : "Waiting for a reliable pose…"}
            </p>
            <span className="field-label" id="color-label">Color</span><div className="color-options" role="group" aria-labelledby="color-label">{colors.map((variant) => { const out = !selectedProduct.variants.some((item) => item.color === variant.color && item.stock > 0); return <button key={variant.color} type="button" className={"color-option " + (selectedVariant.color === variant.color ? "chosen" : "")} style={{ "--swatch": variant.color } as React.CSSProperties} disabled={out} aria-label={variant.colorName + (out ? ", unavailable" : "")} aria-pressed={selectedVariant.color === variant.color} onClick={() => chooseColor(variant.color)}><span /></button>; })}<span className="variant-name">{selectedVariant.colorName}</span></div>
            <label className="field-label" htmlFor="size-choice">Size</label><select id="size-choice" aria-label="Size" value={selectedVariant.size} onChange={(event) => chooseSize(event.target.value)}>{[...new Set(selectedProduct.variants.map((variant) => variant.size))].map((size) => { const variant = colorVariants.find((item) => item.size === size); return <option key={size} value={size} disabled={!variant || variant.stock < 1}>{size}{variant && variant.stock < 1 ? " — sold out" : variant && variant.stock <= 2 ? " — only " + variant.stock + " left" : ""}</option>; })}</select>
            <div className="stock-line" aria-live="polite">{selectedVariant.stock > 0 ? selectedVariant.stock <= 2 ? "Only " + selectedVariant.stock + " left in this size" : "In stock" : "This color and size are unavailable"}</div>
            <div className="selection-actions"><button className="secondary-action" type="button" onClick={addSelectedToOutfit} disabled={selectedVariant.stock < 1}>{outfit.some((piece) => piece.category === selectedProduct.category) ? "Replace outfit piece" : "Add to outfit"}</button><button className="add-button" type="button" onClick={addToBag} disabled={selectedVariant.stock < 1}>Add to bag <span aria-hidden="true">+</span></button></div><p className="action-feedback" role="status">{feedback}</p>
          </section>
          <section className="outfit-panel" aria-label="Current outfit"><div className="bag-heading"><span>YOUR OUTFIT</span><span>{outfit.length} {outfit.length === 1 ? "PIECE" : "PIECES"}</span></div>
            {outfit.length === 0 ? <p className="bag-empty">Add a product to build your outfit. The selected item is the active try-on garment.</p> : <div className="outfit-list">{outfit.map((piece) => { const product = products.find((item) => item.id === piece.productId)!; const variant = product.variants.find((item) => item.id === piece.variantId)!; const active = product.id === selectedProduct.id; return <div className={"outfit-piece " + (active ? "outfit-piece-active" : "")} key={piece.category}><button type="button" onClick={() => { setCategory(product.category); chooseProduct(product); const nextVariant = product.variants.find((item) => item.id === piece.variantId); if (nextVariant) setSelectedVariantId(nextVariant.id); }}> {product.name}<small>{variant.colorName} · Size {variant.size}{active ? " · Active try-on" : ""}</small></button><button type="button" aria-label={"Remove " + product.name + " from outfit"} onClick={() => setOutfit((current) => removeOutfitPiece(current, piece.category))}>Remove</button></div>; })}</div>}
          </section>
          {recommendations.length > 0 && <section className="recommendations-panel" aria-label="Recommended additions"><p className="eyebrow">COMPLETE THE LOOK</p>{recommendations.map(({ product, reason }) => <div className="recommendation" key={product.id}><div><strong>{product.name}</strong><small>{reason}</small></div><button type="button" onClick={() => { const variant = product.variants.find((item) => item.stock > 0); if (variant) { setCategory(product.category); chooseProduct(product); setSelectedVariantId(variant.id); setOutfit((current) => putOutfitPiece(current, product, variant)); } }}>Add piece</button></div>)}</section>}
          <section className="bag-panel" aria-label="Shopping bag"><div className="bag-heading"><span>YOUR BAG</span><span>{cartCount} {cartCount === 1 ? "ITEM" : "ITEMS"}</span></div>
            {cart.length === 0 ? <p className="bag-empty">Your bag is waiting for something good.</p> : <div className="bag-items">{cart.map((line) => { const product = products.find((item) => item.id === line.productId); const variant = product?.variants.find((item) => item.id === line.variantId); if (!product || !variant) return null; return <div className="bag-item" key={line.productId + ":" + line.variantId}><img src={product.images.thumbnail} alt="" /><span className="bag-item-info">{product.name}<small>{variant.colorName} · Size {variant.size}</small></span><div className="quantity-control" aria-label={product.name + " quantity"}><button type="button" aria-label="Decrease quantity" disabled={line.quantity <= 1} onClick={() => updateQuantity(line, variant, -1)}>−</button><span>{line.quantity}</span><button type="button" aria-label="Increase quantity" disabled={line.quantity >= variant.stock} onClick={() => updateQuantity(line, variant, 1)}>+</button></div><b>{currency(line.unitPrice * line.quantity, product.currency)}</b><button className="remove-line" type="button" aria-label={"Remove " + product.name} onClick={() => removeLine(line)}>×</button></div>; })}</div>}
            <div className="bag-total"><span>SUBTOTAL</span><strong>{currency(subtotal, STORE_CURRENCY)}</strong></div>
          </section>
          <section className="assistance-panel" aria-label="Staff assistance"><div><p className="eyebrow">NEED A HAND?</p><h2>Request assistance</h2><p>A staff member can see this request in the local demo feed.</p></div>{assistance?.status === "pending" ? <button type="button" onClick={() => void cancelHelp()}>Cancel request</button> : <button type="button" disabled={assistanceBusy} onClick={() => void requestHelp()}>{assistanceBusy ? "Sending…" : "Request assistance"}</button>}<p className="assistance-feedback" role="status">{assistanceFeedback || (assistance?.status === "pending" ? "A staff member has been notified." : "")}</p></section>
        </aside>
      </div>
      <footer className="footer"><span>SMARTFIT · A BETTER WAY TO FIND YOUR FIT</span><span>SESSION STARTED {new Date(session.startedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} · LOCAL DEVELOPMENT BUILD 0.3.0</span></footer>
    </main>
  );
}
