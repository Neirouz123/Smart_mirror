import { useCallback, useEffect, useRef, useState } from "react";

type ApiStatus = "checking" | "online" | "offline";
type CameraState = "off" | "starting" | "on" | "error";
type Category = "All" | "Tops" | "Bottoms" | "Outerwear";
type Product = {
  id: string;
  name: string;
  category: Exclude<Category, "All">;
  color: string;
  colorName: string;
  price: number;
  size: string;
  detail: string;
};

const products: Product[] = [
  { id: "linen-shirt", name: "Relaxed linen shirt", category: "Tops", color: "#d7cdbb", colorName: "Oat", price: 68, size: "M", detail: "Lightweight · 100% linen" },
  { id: "studio-tee", name: "Studio cotton tee", category: "Tops", color: "#a9b7a2", colorName: "Sage", price: 38, size: "M", detail: "Soft organic cotton" },
  { id: "wide-trouser", name: "Everyday wide trouser", category: "Bottoms", color: "#333c3b", colorName: "Charcoal", price: 84, size: "M", detail: "Relaxed straight leg" },
  { id: "utility-jacket", name: "Utility overshirt", category: "Outerwear", color: "#9b7657", colorName: "Clay", price: 112, size: "M", detail: "Midweight cotton twill" },
];
const money = (value: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);

export default function App() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [apiStatus, setApiStatus] = useState<ApiStatus>("checking");
  const [cameraState, setCameraState] = useState<CameraState>("off");
  const [cameraMessage, setCameraMessage] = useState("");
  const [category, setCategory] = useState<Category>("All");
  const [selectedId, setSelectedId] = useState(products[0].id);
  const [bag, setBag] = useState<string[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    const check = () => fetch("/api/health", { signal: controller.signal })
      .then((response) => { if (!response.ok) throw new Error("Health check failed"); return response.json(); })
      .then(() => setApiStatus("online"))
      .catch((error: unknown) => { if (!(error instanceof Error && error.name === "AbortError")) setApiStatus("offline"); });
    void check();
    const timer = window.setInterval(() => void check(), 15000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, []);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraState("off");
    setCameraMessage("");
  }, []);

  const startCamera = useCallback(async () => {
    setCameraState("starting");
    setCameraMessage("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraState("error");
      setCameraMessage("Camera access is unavailable. Open this page on localhost or use a camera-enabled browser.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      if (!videoRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
      setCameraState("on");
    } catch (error) {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      setCameraState("error");
      const name = error instanceof DOMException ? error.name : "";
      if (name === "NotAllowedError" || name === "SecurityError") setCameraMessage("Camera permission was blocked. Allow camera access in your browser settings, then try again.");
      else if (name === "NotFoundError" || name === "DevicesNotFoundError") setCameraMessage("No camera was found. Connect a camera and try again.");
      else if (name === "NotReadableError" || name === "TrackStartError") setCameraMessage("The camera is busy in another app. Close that app and try again.");
      else setCameraMessage("The camera could not start. Check browser permissions and try again.");
    }
  }, []);

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  const visibleProducts = products.filter((product) => category === "All" || product.category === category);
  const selected = products.find((product) => product.id === selectedId) ?? products[0];
  const bagProducts = bag.map((id) => products.find((product) => product.id === id)).filter((item): item is Product => Boolean(item));
  const bagTotal = bagProducts.reduce((total, product) => total + product.price, 0);

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="SmartFit home"><span className="brand-mark">S</span><span>smartfit<span className="brand-light">.mirror</span></span></a>
        <div className="topbar-right"><span className="room-label"><span className="live-dot" /> FITTING ROOM 01</span><span className="system-status"><span className={`status-dot status-${apiStatus}`} /> API {apiStatus}</span></div>
      </header>

      <div className="workspace">
        <section className="mirror-column" aria-label="Camera fitting view">
          <div className={`mirror-stage ${cameraState === "on" ? "camera-active" : ""}`}>
            <video ref={videoRef} className="camera-video" autoPlay playsInline muted aria-label="Mirrored live camera preview" />
            {cameraState !== "on" && <div className="mirror-empty"><div className="mirror-icon"><span /><span /><span /></div><p className="empty-title">Your mirror is ready</p><p className="empty-copy">Start your camera to see your look in the mirror.</p></div>}
            <div className="mirror-topline"><span>SMARTFIT / MIRROR 01</span><span className="privacy-tag"><span className="lock-icon">◆</span> PRIVATE SESSION</span></div>
            {cameraState === "on" && <div className="mirror-bottomline"><span className="live-dot" /> LIVE PREVIEW <span className="local-note">· stays on this device</span></div>}
          </div>
          <div className="camera-controls">
            <div className="camera-copy"><span className={`camera-indicator camera-${cameraState}`} />{cameraState === "on" ? "Camera is on" : cameraState === "starting" ? "Connecting to camera…" : "Camera is off"}</div>
            {cameraState === "on" ? <button className="camera-button secondary" onClick={stopCamera} type="button">Stop camera <span aria-hidden="true">■</span></button> : <button className="camera-button" onClick={() => void startCamera()} disabled={cameraState === "starting"} type="button">{cameraState === "starting" ? "Starting…" : cameraState === "error" ? "Try camera again" : "Start camera"}<span aria-hidden="true">→</span></button>}
          </div>
          {cameraMessage && <p className="camera-error" role="alert">{cameraMessage}</p>}
          <div className="privacy-note"><span className="lock-icon">◆</span><span>Your camera stays on this device. Video is never recorded or uploaded.</span></div>
        </section>

        <aside className="shop-panel" aria-label="Browse and select items">
          <div className="panel-heading"><div><p className="eyebrow">THE EDIT / 01</p><h1>Find your fit.</h1></div><div className="bag-count" aria-label={`${bag.length} items in bag`}>BAG <span>{bag.length.toString().padStart(2, "0")}</span></div></div>
          <p className="panel-intro">Explore the collection and build a look that feels like you.</p>
          <div className="category-tabs" role="tablist" aria-label="Product categories">{(["All", "Tops", "Bottoms", "Outerwear"] as Category[]).map((item) => <button key={item} role="tab" aria-selected={category === item} className={category === item ? "active" : ""} onClick={() => setCategory(item)} type="button">{item}</button>)}</div>
          <div className="product-list">{visibleProducts.map((product) => <button className={`product-card ${selectedId === product.id ? "selected" : ""}`} key={product.id} onClick={() => setSelectedId(product.id)} type="button" aria-pressed={selectedId === product.id}>
            <span className="product-swatch" style={{ "--swatch": product.color } as React.CSSProperties}><span className="swatch-garment" /></span><span className="product-info"><span className="product-category">{product.category} · {product.colorName}</span><span className="product-name">{product.name}</span><span className="product-detail">{product.detail}</span></span><span className="product-price">{money(product.price)}</span>
          </button>)}</div>
          <div className="selected-panel"><div className="selected-heading"><div><p className="eyebrow">YOUR SELECTION</p><h2>{selected.name}</h2></div><span className="selected-price">{money(selected.price)}</span></div><div className="variant-row"><span>COLOR <b>{selected.colorName}</b></span><span className="color-chip" style={{ background: selected.color }} /><span className="variant-divider" /><span>SIZE <b>{selected.size}</b></span><span className="size-label">{selected.size}</span></div><button className="add-button" type="button" onClick={() => setBag((items) => [...items, selected.id])}>Add to bag <span>+</span></button></div>
          <div className="bag-panel"><div className="bag-heading"><span>YOUR BAG</span><span>{bag.length} {bag.length === 1 ? "ITEM" : "ITEMS"}</span></div>{bagProducts.length === 0 ? <p className="bag-empty">Your bag is waiting for something good.</p> : <div className="bag-items">{bagProducts.map((product, index) => <div className="bag-item" key={`${product.id}-${index}`}><span className="bag-swatch" style={{ background: product.color }} /><span>{product.name}<small>Size {product.size}</small></span><b>{money(product.price)}</b><button type="button" aria-label={`Remove ${product.name} from bag`} onClick={() => setBag((items) => { const copy = [...items]; copy.splice(index, 1); return copy; })}>×</button></div>)}</div>}<div className="bag-total"><span>SUBTOTAL</span><strong>{money(bagTotal)}</strong></div></div>
          <p className="session-note">A little help? Our team is just around the corner.</p>
        </aside>
      </div>
      <footer className="footer"><span>SMARTFIT · A BETTER WAY TO FIND YOUR FIT</span><span>LOCAL DEVELOPMENT BUILD 0.1.0</span></footer>
    </main>
  );
}
