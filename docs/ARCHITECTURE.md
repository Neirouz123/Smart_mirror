# SmartFit Architecture

## Goals and constraints
Support a lightweight local prototype now and a multi-mirror, multi-store deployment later without coupling the product to a particular camera, RFID reader, inference provider, or hosting vendor.

Current environment: Windows 11, 8 GB RAM, integrated graphics, browser + local backend, free/open-source dependencies. Avoid mandatory cloud inference, GPU, Docker, Redis, or a database server in MVP.

## Logical system
~~~mermaid
flowchart LR
  subgraph Mirror["Mirror browser"]
    Camera["Camera API"] --> CV["Pose Landmarker worker"]
    CV --> Overlay["Landmark canvas"]
    Overlay --> UI["Mirror UI / catalog / bag"]
  end
  subgraph Backend["FastAPI backend"]
    API["API routes"] --> Sessions["Session service"]
    API --> Catalog["Catalog service"]
    API --> Devices["Device event gateway"]
    Catalog --> DB[("SQLite initially / PostgreSQL later")]
    Sessions --> DB
  end
  RFID["RFID reader or simulator"] --> Devices
  Presence["Presence sensor or simulator"] --> Devices
  UI <-->|"REST / WebSocket"| API
~~~

**Latency decision:** camera capture, pose inference, and overlay rendering run in the browser. The backend handles business data and discrete events. Do not stream camera frames to FastAPI for the live AR loop.

## Target monorepo
~~~text
smartfit/
├── apps/
│   ├── mirror-web/src/{app,components,features,services,state,styles}/
│   └── retailer-dashboard/             # S6
├── services/api/app/{api,core,domain,schemas,repositories,services}/
├── modules/
│   ├── ar-engine/{pose,segmentation,tracking,garments,rendering,occlusion}/
│   └── recommendations/
├── device-gateway/{contracts,adapters/rfid,adapters/presence,simulator}/
├── packages/{contracts,ui}/
├── data/catalog/
├── docs/
└── infra/{docker,scripts}/
~~~

Create folders when a sprint needs them; avoid empty scaffolding.

## Responsibilities
**Mirror web:** explicit camera permission, camera lifecycle, mirrored preview, local inference, synchronized rendering, UI/session state. Camera frames remain local by default.

**AR engine:** initialize/processFrame/updateGarment/resize/dispose interface; separate pose inference from garment layout; normalized landmarks and confidence thresholds; garment anchor metadata; transparent 2D assets first.

**FastAPI:** catalog and variant lookup, fitting sessions, RFID mapping, device event ingestion, WebSocket broadcast, cart and assistance APIs. Add tenant/store authorization and analytics in B2B phase.

**Device gateway:** vendor adapters translate inputs into stable events. Example:
~~~json
{
  "event_type": "rfid.tag_detected",
  "reader_id": "reader-demo-01",
  "tag_id": "EPC-DEMO-0001",
  "occurred_at": "2026-01-01T10:00:00Z"
}
~~~
The timestamp is illustrative. Production events use actual UTC timestamps and validated device identities. Simulator and physical reader implement the same contract.

## Data model
MVP: Product, ProductVariant, RFIDMapping, FittingSession, SessionSelection, CartItem. Use synthetic catalog data. Do not collect customer names, emails, biometric identifiers, or images for MVP.

B2B: Retailer/Tenant, Store, MirrorDevice, StoreInventory, StaffUser/Role, aggregated analytics. Enforce tenant/store boundaries server-side before a multi-retailer pilot.

## Technology choices
| Concern | MVP | Upgrade path |
|---|---|---|
| UI | React, TypeScript, Vite | Same stack / kiosk shell |
| Camera | Browser MediaDevices | Calibrated industrial camera |
| Pose | MediaPipe Tasks Vision | Benchmark optimized runtimes |
| Rendering | Canvas 2D | WebGL / Three.js / 3D assets |
| Backend | FastAPI | Split services only if justified |
| Events | REST + WebSocket | Broker only if scale requires |
| Persistence | JSON fixtures, then SQLite | PostgreSQL |
| Cache | None | Redis only with measured need |
| Devices | Simulator + adapter contract | Vendor SDK / edge gateway |
| Packaging | Local processes | Docker / edge appliance |
| Hosting | Local development | Sponsor-approved cloud/on-prem |

Do not introduce Kubernetes, microservices, Redis, paid AI APIs, or a GPU requirement in MVP.

## Performance and privacy
- Benchmark FPS, inference time, render time, dropped frames, and input-to-overlay delay separately.
- Start at modest camera resolution; adapt inference frequency to available compute.
- Keep raw video in browser memory; no recording/upload by default.
- Explain camera use, request permission, and provide camera-off/session-end controls.
- Avoid logging RFID/customer associations or unnecessary session details.
- Production requires threat model, retention policy, access controls, and retailer privacy review.

## Architecture decisions
- **ADR-001 Browser-side vision:** avoids video round trips; client performance must be benchmarked.
- **ADR-002 Device adapter boundary:** hardware and simulator share normalized event contracts.
- **ADR-003 Local-first infrastructure:** no mandatory paid/cloud/container/GPU dependency in MVP.

## Sprint 1 implementation

The current mirror app lives in `apps/mirror-web/src`. `catalog.ts` defines typed product variants and synthetic availability; thumbnails are embedded SVG data URIs, so essential catalog images make no external requests. `cart.ts` stores product/variant IDs, quantity, and price in browser memory. The catalog and cart are local demo state, not backed by an API.

`useCamera.ts` owns a single media stream, requests a modest 640×480 user-facing video stream with audio disabled, stops tracks on user action, hidden-tab transition, and unmount, and handles permission/device errors and track termination. Camera processing remains in the browser. The preview is not sent to the FastAPI service.

The only implemented backend route is the local health check. The intended future device event envelope is a contract only; there is no simulator, reader adapter, RFID tag mapping, or physical RFID integration. No fake physical tag IDs are configured.

## Sprint 2 pose tracking implementation

`apps/mirror-web/src/features/pose/` contains a React hook, worker client, MediaPipe module worker, normalized landmark types, confidence and coordinate utilities, canvas overlay, and diagnostics. The hook consumes the existing camera `videoRef`; it does not request a second stream. It creates the worker only while both the camera and the user's pose toggle are active. The worker runs the pinned MediaPipe Tasks Vision package in VIDEO mode with one pose, CPU delegate, and segmentation disabled. Only the 33 normalized landmark points and inference duration are returned to the UI thread; video frames are not persisted or sent to the backend.

The canvas maps normalized points through the same `object-fit: cover` crop and horizontal mirror as the preview, and resizes with `ResizeObserver` and device pixel ratio. The overlay is hidden for no-pose/low-confidence states. Frame creation is limited to 8 FPS at 480×360 initially; after five samples at or above 140 ms, inference adapts to 5 FPS at 320×240. Diagnostics display measured browser inference duration/FPS, render FPS, skipped frames, last successful pose time, resolution, and target rate. These are live diagnostics, not a saved benchmark.

`npm run setup:pose-assets` fetches the 5.8 MB MediaPipe Pose Landmarker Lite float16 model from Google Storage and verifies SHA-256 `59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a` before placing it in the ignored `public/models/` directory. The worker bundles the pinned package's generated module-mode WASM loader source and loads it through an in-memory Blob URL, while Vite serves the matching WASM binary as a local asset. This uses the ES module factory needed in a module worker and prevents Vite from transforming the generated loader. No separate WASM setup step is needed. The Lite model and package are Apache-2.0 licensed. First model setup requires a network connection; runtime inference reads local assets. The MediaPipe Tasks usage tracking may send usage/performance telemetry to Google; no camera frames or landmark arrays are uploaded by the app. The diagnostics' browser animation rate is a measured `requestAnimationFrame` cadence, not a measurement of camera capture or canvas draw throughput. Person segmentation and garment rendering are intentionally not implemented. See README for browser requirements, usage, and manual acceptance steps.
