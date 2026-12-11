import { useEffect, useState } from "react";

type ApiStatus = "checking" | "online" | "offline";

export default function App() {
  const [apiStatus, setApiStatus] = useState<ApiStatus>("checking");

  useEffect(() => {
    const controller = new AbortController();

    fetch("/api/health", { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("API health check failed");
        return response.json();
      })
      .then(() => setApiStatus("online"))
      .catch((error: unknown) => {
        if (error instanceof Error && error.name === "AbortError") return;
        setApiStatus("offline");
      });

    return () => controller.abort();
  }, []);

  return (
    <main className="mirror-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="SmartFit home">
          <span className="brand-mark">S</span>
          <span>smartfit<span className="brand-light">.mirror</span></span>
        </a>
        <div className="system-status">
          <span className={`status-dot status-${apiStatus}`} />
          <span>API {apiStatus}</span>
        </div>
      </header>

      <section className="welcome">
        <p className="eyebrow">THE FUTURE OF IN-STORE FITTING</p>
        <h1>Your fitting room,<br /><span>reimagined.</span></h1>
        <p className="intro">
          Explore a new way to discover your style. Your interactive fitting
          experience will appear here.
        </p>
        <div className="actions">
          <button className="primary-button" type="button" disabled>
            Start fitting <span aria-hidden="true">→</span>
          </button>
          <span className="coming-soon">Camera experience arrives in Sprint 1</span>
        </div>
      </section>

      <section className="preview" aria-label="Fitting room preview">
        <div className="preview-glow" />
        <div className="mirror-frame">
          <div className="mirror-inner">
            <div className="mirror-label">SMARTFIT / MIRROR 01</div>
            <div className="person-placeholder">
              <div className="person-head" />
              <div className="person-body" />
              <div className="person-leg person-leg-left" />
              <div className="person-leg person-leg-right" />
            </div>
            <div className="mirror-hint">YOUR LIVE FITTING VIEW</div>
          </div>
        </div>
        <div className="preview-caption">
          <span>01 / INTERACTIVE MIRROR</span>
          <span>DESIGNED FOR RETAIL</span>
        </div>
      </section>

      <footer className="footer">
        <span>SMARTFIT · RETAIL TECHNOLOGY</span>
        <span>LOCAL DEVELOPMENT BUILD 0.1.0</span>
      </footer>
    </main>
  );
}
