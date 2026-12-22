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

type ApiStatus = "checking" | "online" | "offline";
type CategoryFilter = "all" | Product["category"];
const categories: Array<{ id: CategoryFilter; label: string }> = [
  { id: "all", label: "All pieces" }, { id: "tops", label: "Tops" },
  { id: "bottoms", label: "Bottoms" }, { id: "outerwear", label: "Outerwear" },
];
const currency = (amount: number, code: string) => new Intl.NumberFormat("en-US", { style: "currency", currency: code }).format(amount);

export default function App() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const camera = useCamera(videoRef);
  const pose = usePoseTracking(videoRef, camera.status === "active");
  const [apiStatus, setApiStatus] = useState<ApiStatus>("checking");
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [selectedProductId, setSelectedProductId] = useState(products[0].id);
  const [selectedVariantId, setSelectedVariantId] = useState(products[0].variants.find((variant) => variant.stock > 0)?.id ?? products[0].variants[0].id);
  const [cart, setCart] = useState<CartLine[]>([]);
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
      setActiveDemoTag(event.tag_id);
      if (activeRfidTag.current?.readerId === event.reader_id && activeRfidTag.current.tagId === event.tag_id) return;
      activeRfidTag.current = { readerId: event.reader_id, tagId: event.tag_id };
      const resolved = resolveDemoTag(event.tag_id);
      if (!resolved) {
        setRfidFeedback("Unrecognized demo tag. Please select an item manually.");
        return;
      }
      selectionSource.current = { kind: "rfid", readerId: event.reader_id, tagId: event.tag_id };
      setSelectedProductId(resolved.product.id);
      setSelectedVariantId(resolved.variant.id);
      setFeedback("");
      setRfidFeedback(`Detected ${resolved.product.name} · ${resolved.variant.colorName}, size ${resolved.variant.size}.`);
      return;
    }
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
    selectionSource.current = { kind: "touch" };
    activeRfidTag.current = null;
    setRfidFeedback("Touchscreen selection active.");
    setSelectedProductId(product.id);
    setSelectedVariantId(product.variants.find((variant) => variant.stock > 0)?.id ?? product.variants[0].id);
    setFeedback("");
  };
  const chooseColor = (color: string) => {
    selectionSource.current = { kind: "touch" };
    activeRfidTag.current = null;
    setRfidFeedback("Touchscreen selection active.");
    const options = selectedProduct.variants.filter((variant) => variant.color === color);
    const match = options.find((variant) => variant.size === selectedVariant.size && variant.stock > 0) ?? options.find((variant) => variant.stock > 0) ?? options[0];
    if (match) setSelectedVariantId(match.id);
  };
  const chooseSize = (size: string) => {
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

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="SmartFit home"><span className="brand-mark">S</span><span>smartfit<span className="brand-light">.mirror</span></span></a>
        <div className="topbar-right"><span className="room-label"><span className="live-dot" /> FITTING ROOM 01</span><span className="system-status" aria-live="polite"><span className={"status-dot status-" + apiStatus} /> API {apiStatus}</span></div>
      </header>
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
            <button className="add-button" type="button" onClick={addToBag} disabled={selectedVariant.stock < 1}>Add to bag <span aria-hidden="true">+</span></button><p className="action-feedback" role="status">{feedback}</p>
          </section>
          <section className="bag-panel" aria-label="Shopping bag"><div className="bag-heading"><span>YOUR BAG</span><span>{cartCount} {cartCount === 1 ? "ITEM" : "ITEMS"}</span></div>
            {cart.length === 0 ? <p className="bag-empty">Your bag is waiting for something good.</p> : <div className="bag-items">{cart.map((line) => { const product = products.find((item) => item.id === line.productId); const variant = product?.variants.find((item) => item.id === line.variantId); if (!product || !variant) return null; return <div className="bag-item" key={line.productId + ":" + line.variantId}><img src={product.images.thumbnail} alt="" /><span className="bag-item-info">{product.name}<small>{variant.colorName} · Size {variant.size}</small></span><div className="quantity-control" aria-label={product.name + " quantity"}><button type="button" aria-label="Decrease quantity" disabled={line.quantity <= 1} onClick={() => updateQuantity(line, variant, -1)}>−</button><span>{line.quantity}</span><button type="button" aria-label="Increase quantity" disabled={line.quantity >= variant.stock} onClick={() => updateQuantity(line, variant, 1)}>+</button></div><b>{currency(line.unitPrice * line.quantity, product.currency)}</b><button className="remove-line" type="button" aria-label={"Remove " + product.name} onClick={() => removeLine(line)}>×</button></div>; })}</div>}
            <div className="bag-total"><span>SUBTOTAL</span><strong>{currency(subtotal, STORE_CURRENCY)}</strong></div>
          </section>
          <p className="session-note">A little help? Our team is just around the corner.</p>
        </aside>
      </div>
      <footer className="footer"><span>SMARTFIT · A BETTER WAY TO FIND YOUR FIT</span><span>LOCAL DEVELOPMENT BUILD 0.2.0</span></footer>
    </main>
  );
}
