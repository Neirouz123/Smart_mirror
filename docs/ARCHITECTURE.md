# SmartFit Architecture

## Goals and constraints
Support a lightweight local prototype now and a multi-mirror, multi-store deployment later without coupling the product to a particular camera, RFID reader, inference provider, or hosting vendor.

Current environment: Windows 11, 8 GB RAM, integrated graphics, browser + local backend, free/open-source dependencies. Avoid mandatory cloud inference, GPU, Docker, Redis, or a database server in MVP.

## Current implementation (Sprint 5 in progress)

~~~mermaid
flowchart LR
  subgraph Browser["React mirror browser"]
    Catalog["Synthetic catalog"]
    App["Selection + in-memory bag"]
    Camera["Camera + pose/garment pipeline"]
    Sim["Dev RFID simulator"]
    Validate["Strict TypeScript event validation"]
    Map["Synthetic tag mapping"]
    Catalog --> App
    Camera --> App
    Sim -->|"HTTP POST normalized event"| API
    WS --> Validate --> Map --> App
  end
  subgraph API["Local FastAPI process"]
    Health["GET /api/health"]
    Ingress["Dev event route: validate, dedupe, order"]
    Hub["Single active mirror WebSocket"]
    Ingress --> Hub
  end
  Hub -->|"normalized event"| WS["/api/ws/mirror"]
~~~

The synthetic catalog, fitting session, selection, outfit, cart, and customer assistance display state live in the browser. An active fitting session is a mount boundary: ending or timing out unmounts camera, pose, RFID, outfit, cart, and feedback state. Camera and pose processing remain browser-local. FastAPI supplies health, environment-gated RFID event ingress/WebSocket, and a bounded in-memory staff assistance feed. There is no database, backend catalog/session/cart service, presence sensor, or physical reader. Assistance event timestamps and session IDs are retained only in the running API process.

### Session shopping domains

`features/session/sessionDomain.ts` creates unique local session IDs and timestamps, one outfit item per category, and deterministic recommendations. The current selected product/variant is the active try-on garment; selecting a catalog item, outfit piece, or RFID-mapped variant updates the same selection. Unsupported bottoms and outerwear remain clearly labelled as unavailable for 2D try-on. Outfit and session cart are transient and are cleared by unmount on manual end or inactivity timeout.

Meaningful pointer, keyboard, input, and accepted RFID activity reset the inactivity clock. Its default is 15 minutes; `VITE_SESSION_TIMEOUT_MS` can set a local value of at least 10 seconds for demonstrations. A 60-second warning offers **Continue fitting**. Pose motion does not reset the timeout. Ending or timing out the session unmounts `useCamera` and `usePoseTracking`, releasing camera tracks and disposing the worker through their existing cleanup paths. Late assistance responses are ignored after the session ends.

Recommendations are deterministic rules over outfit categories, selected product, cart contents, and variant stock. The implementation prefers a complementary top/bottom and a layer where available, excludes selected/outfit/cart products, and shows the reason next to each suggestion. It does not call an external service.

Customer assistance posts a session ID to `POST /api/dev/assistance/requests`. FastAPI creates a timestamped in-memory event and deduplicates a pending event for that session. Staff can observe requests through `GET /api/dev/assistance/requests` or the FastAPI docs; `POST /api/dev/assistance/requests/{event_id}/resolve` resolves one. The customer can cancel a pending request through the matching `/cancel` action. This is a local demo feed, not persistent storage or a production notification system.

## Future logical system (planned, not implemented)
~~~mermaid
flowchart LR
  subgraph Mirror["Mirror browser"]
    Camera["Camera API"] --> CV["Pose Landmarker worker"]
    CV --> Landmarks["Normalized landmarks"]
    Landmarks --> Geometry["Garment geometry"]
    Geometry --> Garment["Garment canvas"]
    Landmarks --> Overlay["Skeleton canvas"]
    Garment --> UI["Mirror UI / catalog / bag"]
    Overlay --> UI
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

## Future target monorepo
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

## Planned responsibilities
**Mirror web:** explicit camera permission, camera lifecycle, mirrored preview, local inference, synchronized rendering, UI/session state. Camera frames remain local by default.

**AR engine:** initialize/processFrame/updateGarment/resize/dispose interface; separate pose inference from garment layout; normalized landmarks and confidence thresholds; garment anchor metadata; transparent 2D assets first.

**Future FastAPI:** catalog and variant lookup, persisted fitting sessions, server-side RFID mapping, and persistent cart/assistance APIs. The current API has health, the development event ingress and single-mirror WebSocket, plus the in-memory development assistance feed described above. Add tenant/store authorization and analytics in B2B phase.

**Future device gateway:** vendor adapters translate inputs into stable events. The current implementation has no separate gateway package; its simulator posts to the FastAPI dev route. Example normalized payload:
~~~json
{
  "event_type": "rfid.tag_detected",
  "event_id": "demo-event-0001",
  "reader_id": "demo-reader-01",
  "tag_id": "DEMO-TAG-LINEN-OAT-M",
  "sequence": 1,
  "occurred_at": "2026-12-22T10:00:00Z"
}
~~~
Use the same shape with `rfid.tag_lost`. Identifiers above are synthetic; they are not EPCs from a physical tag.

## Data model
**Current:** `Product` and `ProductVariant` are defined in the frontend catalog; tag-to-variant demo mappings live in `features/rfid/tagMapping.ts`; cart lines and selection are in-memory frontend state. No persistence or backend catalog mapping exists. Use synthetic catalog data. Do not collect customer names, emails, biometric identifiers, or images for MVP.

**Future:** RFIDMapping, FittingSession, SessionSelection, and CartItem can move server-side if persistence or session APIs are introduced. This is not part of the current implementation.

**Future B2B:** Retailer/Tenant, Store, MirrorDevice, StoreInventory, StaffUser/Role, aggregated analytics. Enforce tenant/store boundaries server-side before a multi-retailer pilot.

## Technology choices
| Concern | MVP | Upgrade path |
|---|---|---|
| UI | React, TypeScript, Vite | Same stack / kiosk shell |
| Camera | Browser MediaDevices | Calibrated industrial camera |
| Pose | MediaPipe Tasks Vision | Benchmark optimized runtimes |
| Rendering | Canvas 2D | WebGL / Three.js / 3D assets |
| Backend | FastAPI | Split services only if justified |
| Events | REST + WebSocket | Broker only if scale requires |
| Persistence | None; synthetic catalog and cart are in-memory | SQLite, then PostgreSQL if required |
| Cache | None | Redis only with measured need |
| Devices | Development-only local simulator; no physical reader | Vendor SDK / edge gateway |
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

At Sprint 1, the only backend route was the health check. The current backend also provides the development-gated Sprint 4 event ingress and mirror WebSocket. It has no catalog/session/cart API or physical RFID integration; demo mappings and synthetic IDs are in the frontend.

## Sprint 2 pose tracking implementation

`apps/mirror-web/src/features/pose/` contains a React hook, worker client, MediaPipe module worker, normalized landmark types, confidence and coordinate utilities, canvas overlay, and diagnostics. The hook consumes the existing camera `videoRef`; it does not request a second stream. It creates the worker only while both the camera and the user's pose toggle are active. The worker runs the pinned MediaPipe Tasks Vision package in VIDEO mode with one pose, CPU delegate, and segmentation disabled. Only the 33 normalized landmark points and inference duration are returned to the UI thread; video frames are not persisted or sent to the backend.

The canvas maps normalized points through the same `object-fit: cover` crop and horizontal mirror as the preview, and resizes with `ResizeObserver` and device pixel ratio. The overlay is hidden for no-pose/low-confidence states. Frame creation is limited to 8 FPS at 480×360 initially; after five samples at or above 140 ms, inference adapts to 5 FPS at 320×240. Diagnostics display measured browser inference duration/FPS, render FPS, skipped frames, last successful pose time, resolution, and target rate. These are live diagnostics, not a saved benchmark.

`npm run setup:pose-assets` fetches the 5.8 MB MediaPipe Pose Landmarker Lite float16 model from Google Storage and verifies SHA-256 `59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a` before placing it in the ignored `public/models/` directory. The worker bundles the pinned package's generated module-mode WASM loader source and loads it through an in-memory Blob URL, while Vite serves the matching WASM binary as a local asset. This uses the ES module factory needed in a module worker and prevents Vite from transforming the generated loader. No separate WASM setup step is needed. The Lite model and package are Apache-2.0 licensed. First model setup requires a network connection; runtime inference reads local assets. The MediaPipe Tasks usage tracking may send usage/performance telemetry to Google; no camera frames or landmark arrays are uploaded by the app. The diagnostics' browser animation rate is a measured `requestAnimationFrame` cadence, not a measurement of camera capture or canvas draw throughput. See README for browser requirements, usage, and manual acceptance steps.

## Sprint 3 2D garment rendering

`apps/mirror-web/src/features/garments/` keeps garment metadata, geometry, smoothing, and the garment canvas separate from MediaPipe. `GARMENTS` maps the two supported catalog tops to the original local SVG assets in `public/garments/`; these silhouettes were drawn for this project and have no external asset source. They can be replaced with transparent PNG/WebP while keeping the same metadata and renderer contract. Catalog items without a matching supported asset, such as bottoms and outerwear, show a try-on unavailable message.

The renderer receives the selected garment configuration, variant color, pose state, and normalized landmarks. It uses shoulders 11/12 for the midpoint, width, and shoulder-line angle; hips 23/24 estimate torso height. All four anchors must pass the existing 0.45 visibility/presence gate and have finite normalized coordinates in `[0,1]`. The geometry width is the larger of shoulder width × garment scale or torso height × asset aspect ratio × torso scale. Height follows the asset reference aspect ratio. The configured shoulder anchor (`x=0.5`, `y=0.13`), vertical/horizontal offsets, scale, and rotation adjustments calibrate the source artwork. Coordinates go through the skeleton's `mapLandmarkToCanvas`, which applies `object-fit: cover` and the single horizontal mirror.

Geometry is smoothed with a time-aware exponential moving average: `alpha = 1 - exp(-elapsedMs / 65)`. The 65 ms time constant reduces single-frame jitter while remaining responsive at the pose pipeline's target cadence. New landmarks update the target geometry; one `requestAnimationFrame` loop interpolates and draws the current geometry between pose updates without running inference or updating React state per frame. Invalid geometry and any non-tracking state cancel the loop, clear the garment canvas, and reset the smoother, so recovery starts from the new valid pose without stale drift. The canvas is separate and beneath the skeleton and uses the same stage bounds, mirrored cover mapping, and device pixel ratio. Canvas resizing recalculates target geometry before the next draw. The renderer adds no camera, worker, or inference work. The selected variant color is applied as a translucent canvas tint.

The SVG assets are original project placeholders (no third-party source or license). To add a garment: add a transparent front-facing asset under `public/garments/`, set the matching `Product.images.garmentOverlay`, add a `GarmentConfig` entry with its exact `src`, reference dimensions/aspect, shoulder anchor, and calibration values, then test the new product's geometry and asset switch. Keep source coordinates and the shared mapping utility; do not mirror landmarks independently.

Known limits: this is a flat 2D silhouette, not size-accurate fitting; calibration is approximate and should be reviewed on the target camera/viewports. The garment is drawn over arms and hands because occlusion masks are disabled. The pinned `@mediapipe/tasks-vision` 1.4.0 declarations include optional `outputSegmentationMasks` and `segmentationMasks`, but the current worker explicitly disables mask output and only forwards landmarks. Turning masks on would add worker/main-thread transfer and CPU/memory work that has not been measured on the 8 GB integrated-graphics target; retain the pose-only path and track segmentation/arm occlusion as follow-up work.

## Sprint 4 RFID device events

`services/api/app/device_events.py` defines the vendor-neutral discriminated Pydantic contract. Events contain exactly `event_type`, `event_id`, `reader_id`, `tag_id`, `sequence`, and `occurred_at`. Types are `rfid.tag_detected` and `rfid.tag_lost`; identifiers are nonblank bounded strings, `sequence` is a positive safe integer, extra fields are rejected, and timestamps must be ISO 8601 strings with UTC offset. `POST /api/dev/rfid/events` validates, deduplicates event IDs in a bounded 512-entry in-memory cache, and rejects a sequence that is not greater than the latest accepted sequence for that reader. Accepted events are broadcast to the single active `GET /api/ws/mirror` subscriber. Repeated event IDs return accepted/duplicate without broadcasting; stale sequences return `accepted: false`. The cache and sequence watermark are process-local and reset when the API restarts.

The simulator is enabled only when `SMARTFIT_ENABLE_RFID_SIMULATOR=true`; the ingress otherwise responds 404. The Vite development build alone renders simulator controls. The browser subscribes to the mirror WebSocket and retries a dropped connection with exponential backoff capped at five seconds. Events are validated again in TypeScript before use. The frontend mapping in `features/rfid/tagMapping.ts` joins synthetic tag labels to existing catalog product and variant IDs; the catalog itself is not copied.

**Ordering rules:** `sequence` is authoritative within one `reader_id`; the reader adapter must increase it for every detected or lost event and preserve monotonicity across WebSocket reconnects. The backend and browser reject a sequence less than or equal to the latest accepted sequence for that reader. This handles equal timestamps and timestamp disorder from the same reader. `event_id` deduplication handles redelivery of one event; the sequence check also catches a repeated read assigned a new event ID but an old sequence. When events switch to a different reader ID, the browser uses `occurred_at` to reject an event older than the latest accepted cross-reader event. A reader process that cannot preserve its sequence after restart must use a new reader ID for that session. Both dedupe caches are bounded at 512 entries; the sequence watermark remains effective after an event ID leaves the cache.

A `rfid.tag_lost` event clears only when both its reader ID and tag ID match the currently active RFID tag, and only clears the selected variant if RFID still owns selection. A newer tag detection prevents an older tag loss from clearing it. Touchscreen product/color/size changes take ownership of the same selection state; a later fresh RFID detection can take ownership again. Cart state is not coupled to tag presence. The local mirror currently has one simulator reader and one active WebSocket client.

The demo labels are `DEMO-TAG-LINEN-OAT-M` (linen shirt, Oat, M), `DEMO-TAG-TEE-SAGE-M` (cotton tee, Sage, M), and `DEMO-TAG-TROUSER-CHARCOAL-L` (wide trouser, Charcoal, L), emitted by `demo-reader-01`. They are synthetic development identifiers and do not represent real EPC values or connected hardware. A future vendor adapter should translate its reader SDK callbacks into this same six-field contract and deliver them through an explicitly configured transport; no vendor package or physical device is currently present.
