# Local Development Guide

## Target environment
Windows 11, Node.js 20.19+ or 22.12+, Python 3.11/3.12 64-bit, Git, and VS Code recommended. The initial setup is intentionally lightweight for an 8 GB RAM computer with integrated graphics. Docker, a GPU, cloud services, and a database are not required.

## Verify prerequisites
~~~powershell
node --version
npm --version
py --version
git --version
~~~

Installers: https://nodejs.org/ | https://www.python.org/downloads/windows/ | https://git-scm.com/downloads/win | https://code.visualstudio.com/

## Clone the repository
~~~powershell
cd $HOME\Documents
git clone https://github.com/Neirouz123/Smart_mirror.git
cd Smart_mirror
code .
~~~

## Start the frontend
Open a PowerShell terminal at the repository root:
~~~powershell
cd apps/mirror-web
npm ci
npm run setup:pose-assets
npm run dev
~~~

Open http://127.0.0.1:5173. The Vite development server proxies `/api` requests to the local FastAPI service at http://127.0.0.1:8000.

Production build check:
~~~powershell
npm run typecheck
npm test
npm run build
~~~

The one-time setup downloads and verifies the local Lite pose model; the model is not committed. The worker loads MediaPipe's module-mode WASM loader from an in-memory Blob URL and uses its matching Vite-served local WASM binary, avoiding Vite transforming the generated loader. Pose tracking requires a modern browser with WebAssembly, module workers, `createImageBitmap`, `ResizeObserver`, Blob URLs, and camera access on localhost or HTTPS. Start the camera, then use **Pose tracking** to enable/disable the overlay. Tracking failure leaves the camera and catalog available. Open **Diagnostics** to inspect real-time browser measurements. The model uses CPU inference, one pose, no segmentation, and adapts down from 480×360/8 FPS to 320×240/5 FPS when repeated inference durations are slow. Those values are target settings, not measured performance guarantees.

### Sprint 3 try-on walkthrough

1. Start the app and enable the camera. Allow access in the browser when prompted.
2. Enable **Pose tracking** and confirm the pose state reports one tracked person.
3. Select **Relaxed linen shirt** and check shoulder/torso anchor placement and scale.
4. Move left, right, forward, and backward; check that the garment follows without visible lag or jitter between pose updates.
5. Rotate and tilt the upper body; check garment rotation against the shoulder line.
6. Select **Studio cotton tee** and change its color. Confirm neither selection restarts the camera or pose worker.
7. Temporarily leave the camera frame, then return. Confirm the overlay clears while absent and reacquires without stale geometry.
8. Resize the browser window and check the mirrored preview, garment registration, and canvas scaling.
9. Stop and restart the camera; confirm the stream and pose worker recover.

Bottoms and outerwear show an explicit unsupported-item message. The silhouettes are flat calibration placeholders, not realistic fit or cloth simulation; arms and hands can appear underneath the garment. Automated coverage includes geometry anchors/scaling/rotation, invalid landmarks, crop mapping, time-aware interpolation, RAF start/duplicate/cancel behavior, tracking-loss clearing and recovery, asset load/switch/error handling, DPR canvas sizing and resize recalculation, plus the application-level product-switch check for camera/worker preservation. Tests use mocked frames and do not require a webcam.

### Sprint 3 verification record

Live preview check (user-confirmed): the garment follows upper-body movement; stepping out of view clears the overlay and returning reacquires it; narrow and wide browser sizes both work. The live camera detected one person, the preview displayed as active, and switching from shirt to tee and changing color kept tracking active. Camera restart also succeeded. Sustained performance and full browser/device benchmark metadata remain unmeasured; see the Sprint 2 benchmark record below. Keep configured FPS values separate from observed results.

### Pose worker lifecycle

The worker moves through idle, initializing, ready/failed, disposing, and disposed states. A dispose request prevents new initialization and inference immediately. If MediaPipe initialization is pending, the worker waits for it to settle; a model created after the request is retained only long enough to close it. The worker posts its `disposed` acknowledgment after resource cleanup and closes its worker scope afterward. Repeated disposal shares the same cleanup operation. The main-thread `PoseTracker.ready` promise rejects promptly when tracking is canceled, while `dispose()` waits for the worker acknowledgment (or a worker failure) before terminating it. Canceled hook effects ignore late initialization failures and stale messages.

Frontend regression tests exercise deferred model creation during disposal, normal initialization/inference, initialization failure, repeated disposal, messages after disposal, disposal before initialization, and rapid enable/disable retry. They complement the hook, tracker, camera, and coordinate mapping tests; they do not replace checking camera behavior on the target Windows device.

## Start the backend
Open a second PowerShell terminal:
~~~powershell
cd $HOME\Documents\Smart_mirror\services\api
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements-dev.txt
$env:SMARTFIT_ENABLE_RFID_SIMULATOR = "true"
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
~~~

If PowerShell blocks activation:
~~~powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\.venv\Scripts\Activate.ps1
~~~

- API docs: http://127.0.0.1:8000/docs
- Health endpoint: http://127.0.0.1:8000/api/health

### Sprint 4 local RFID simulator

The simulator is local development functionality. In the backend PowerShell terminal above, setting `$env:SMARTFIT_ENABLE_RFID_SIMULATOR = "true"` enables the `POST /api/dev/rfid/events` route for that process. The Vite development build shows a collapsible **RFID demo simulator** section; a production build does not render these controls. Start the frontend in a separate PowerShell terminal from the repository root:

~~~powershell
cd apps/mirror-web
npm run dev
~~~

The backend accepts the normalized six-field event below (the `event_type` is a discriminator). `sequence` is a positive, monotonically increasing safe integer for that `reader_id`:

~~~json
{
  "event_type": "rfid.tag_detected",
  "event_id": "demo-event-001",
  "reader_id": "demo-reader-01",
  "tag_id": "DEMO-TAG-LINEN-OAT-M",
  "sequence": 1,
  "occurred_at": "2026-12-22T12:00:00Z"
}
~~~

Tag loss uses the same shape with `"event_type": "rfid.tag_lost"` and the next sequence. The server rejects unknown event types, extra fields, blank/oversized identifiers, non-string timestamps, and timestamps without UTC offset. Event IDs are deduplicated in a bounded in-memory cache; duplicate IDs are accepted as duplicates and are not broadcast. Sequences must increase even when timestamps tie or arrive out of order. A lower/equal sequence is rejected with `stale: true`; the browser also checks sequence numbers before changing selection. Repeated reads with distinct event IDs are idempotent while the same reader/tag is active. A loss from an older tag cannot clear a newer tag's selection. Touchscreen selection takes ownership, and the cart is independent of tag presence. Unknown tags show recoverable feedback without changing the product or blocking manual browsing. Each simulator page session uses its own synthetic reader ID suffix so a page reload starts a fresh sequence stream. A physical adapter should keep sequence monotonic across WebSocket reconnects and use a new reader ID if it must reset its sequence. The browser validates WebSocket messages and retries an interrupted connection with exponential backoff capped at five seconds.

Three synthetic demo identifiers map to existing catalog variants:

- `DEMO-TAG-LINEN-OAT-M` → Relaxed linen shirt, Oat, M.
- `DEMO-TAG-TEE-SAGE-M` → Studio cotton tee, Sage, M.
- `DEMO-TAG-TROUSER-CHARCOAL-L` → Everyday wide trouser, Charcoal, L.

With both terminals running, open the simulator panel, detect a tag, remove it, test the unknown-tag button, and use disconnect/reconnect. While disconnected, the catalog and cart remain available; reconnect does not require a page reload. These identifiers are not real EPCs. No physical reader or tags are connected. A future reader-specific adapter must translate vendor callbacks into this same normalized event contract; the application and UI should remain vendor-neutral.

### Sprint 4 local verification record — 2026-12-22

In the local Chrome preview, FastAPI reported online and the mirror WebSocket reported connected. Detecting `DEMO-TAG-LINEN-OAT-M` selected Relaxed linen shirt, Oat, size M. Repeating the same read kept the same status and selection. The unknown-tag control showed “Unrecognized demo tag. Please select an item manually.” Tag removal returned the status to “No active RFID tag.” Disconnect/reconnect changed the connection status and restored the controls without reloading. Stopping FastAPI showed disconnected while the catalog stayed available; selecting Studio cotton tee worked while offline. Restarting FastAPI automatically reconnected the WebSocket and kept the touchscreen selection. The user later confirmed a live walkthrough of camera, pose, garment preview, and RFID product switching. No physical reader is available.

## Sprint 5 customer journey

The app opens on an idle fitting-room screen. **Start fitting** creates a unique local session ID and timestamp. The session owns selection, one outfit piece per category, cart, and assistance state; **End fitting** or inactivity unmounts these states and stops camera/pose resources. The default timeout is 15 minutes. Set `$env:VITE_SESSION_TIMEOUT_MS = "30000"` in the Vite terminal for a shorter local timeout (minimum 10 seconds); the app shows a warning for the final 60 seconds and offers **Continue fitting**. Pointer, keyboard, text input, and accepted RFID events reset the timer, while pose movement does not.

Use **Add to outfit** to add or replace a product in its category. Selecting another outfit piece makes it the active try-on garment. Only the linen shirt and cotton tee have 2D overlays; bottoms and outerwear show the existing unsupported try-on message. Add-to-bag remains separate from outfit membership. Cart state disappears when the session ends.

The **Complete the look** suggestions use fixed category rules and available catalog stock. They exclude selected, outfit, and cart products and display a short explanation.

**Request assistance** sends a timestamped session event to the local API. A second pending request from the same session is deduplicated. The staff-visible demo feed is `GET http://127.0.0.1:8000/api/dev/assistance/requests`; staff can resolve an event with `POST /api/dev/assistance/requests/{event_id}/resolve`, and the customer can cancel their pending event in the mirror. Events exist only in API memory and are not sent to a real staff device.

Sprint 4's final camera/pose/garment/RFID product-switch walkthrough was manually confirmed by the user. Sprint 5's complete start-to-end journey still needs a final user walkthrough; automated tests are not a substitute for a real webcam check.

Run backend smoke tests from `services/api` with the virtual environment active:
~~~powershell
python -m pytest
~~~

Run Python lint checks:
~~~powershell
ruff check .
~~~

## Sprint 1 verification status
Sprint 1 review commit `de39b26` passed GitHub Actions run [#4](https://github.com/Neirouz123/Smart_mirror/actions/runs/49002319441). Frontend typecheck, 22 tests, build, backend pytest, and Ruff passed. The user confirmed manual camera operation and the narrow viewport walkthrough.

The Sprint 2 reliability follow-up is commit `a55a462`, which passed [GitHub Actions run #7](https://github.com/Neirouz123/Smart_mirror/actions/runs/49028698592) with frontend and backend jobs successful (51 frontend tests, typecheck, production build, backend pytest, and Ruff).

Backend validation from `services/api`:
~~~powershell
python -m pytest
ruff check .
~~~

## Sprint 1 mirror walkthrough
1. Start the API and frontend using the commands above; confirm the header reports API online (or offline if the API is stopped).
2. Select **Start camera** and allow access when the browser asks. Confirm the preview appears; the preview element is mirrored by CSS.
3. Stop the camera and confirm its indicator changes to off. Navigate away while the camera is on and confirm the browser camera indicator turns off.
4. Deny camera access, then try again after allowing it. Also check the missing-camera message on a device without a camera.
5. Filter the catalog, select different products, choose color and size, add the same variant twice, adjust quantity, remove a line, and confirm the subtotal updates.
6. Resize to a narrow mobile viewport and confirm the camera view and catalog remain usable.

The automated camera checks use mocked browser media APIs and do not replace checking the actual webcam. The user confirmed the manual camera and narrow viewport checks on 2026-12-12. Camera frames remain in the browser and are not sent to the API or stored.

Camera frames stay in the browser and are not sent to the API or stored by the app. Camera access requires localhost or another secure browser context.

## Sprint 2 manual acceptance status

### User-confirmed checks

The user confirmed pose tracking works, landmarks align at desktop and narrow viewport sizes, tracking recovers after leaving/re-entering frame, camera stop/restart works during tracking, touch interactions work, and camera access checks passed on 2026-12-12. These checks are user-confirmed; the automated suite uses mocked camera/worker data.

### Still outstanding

- Complete benchmark record: laptop/CPU/RAM, Windows build, browser/version, exact desktop and narrow viewport dimensions, per-interval inference FPS, browser animation FPS, skipped-frame counts, and adaptive profile were not recorded. The user reports inference stayed between 32 and 69 ms during the desktop and narrow viewport runs.

### Individual live diagnostics snapshots — 2026-12-12

Values transcribed from the user's camera-session video. These are individual snapshots, not averages or a sustained benchmark.

| Sample | Inference | Inference rate | Browser animation | Skipped frames | Last pose | Input / target | Profile |
|---|---:|---:|---:|---:|---:|---|---|
| A | 40.1 ms | 7.8 FPS | 60.1 FPS | 3 | 0.3 s ago | 480×360 / 8 FPS | Standard |
| B | 68.4 ms | 7.1 FPS | 60.1 FPS | 1 | 0.2 s ago | 480×360 / 8 FPS | Standard |

| Benchmark metadata | Value |
|---|---|
| Laptop model | Not provided |
| CPU | Not provided |
| RAM | Project target is 8 GB; actual device value not confirmed |
| Windows version/build | Project target is Windows 11; exact version/build not provided |
| Browser name/version | Not provided |
| CSS viewport dimensions | Not provided |

### Five-minute benchmark procedure

1. Start the frontend with the documented command; the API is not required for camera or pose inference.
2. Start the camera and enable pose tracking. Open **Developer diagnostics**.
3. Set and record the viewport size. Warm up for 60 seconds, then keep tracking active for five minutes without changing resolution or profile.
4. At the start and once each minute, record inference duration, inference FPS, browser animation FPS, cumulative skipped frames, and adaptive profile. Record the skipped-frame increase for each interval.
5. Record laptop model, CPU, RAM, Windows version/build, browser name/version, viewport width×height, and input resolution/target FPS.
6. Repeat the run at desktop and narrow viewport sizes. Keep each viewport's results separate.

| Viewport | Time | Inference ms | Inference FPS | Browser animation FPS | Skipped frames (total / interval delta) | Input / target | Profile |
|---|---:|---:|---:|---:|---:|---|---|
| Desktop | 0 min |  |  |  |  |  |  |
| Desktop | 1 min |  |  |  |  |  |  |
| Desktop | 2 min |  |  |  |  |  |  |
| Desktop | 3 min |  |  |  |  |  |  |
| Desktop | 4 min |  |  |  |  |  |  |
| Desktop | 5 min |  |  |  |  |  |  |
| Narrow | 0 min |  |  |  |  |  |  |
| Narrow | 1 min |  |  |  |  |  |  |
| Narrow | 2 min |  |  |  |  |  |  |
| Narrow | 3 min |  |  |  |  |  |  |
| Narrow | 4 min |  |  |  |  |  |  |
| Narrow | 5 min |  |  |  |  |  |  |

Do not use configured target FPS as a measured result or infer sustained performance from the two snapshots above.

### User-reported viewport benchmark follow-up — 2026-12-12

The user reports that the brief torso-occlusion/recovery check passed and that the desktop and narrow viewport benchmark checks both worked. Inference duration was reported in the 32–69 ms range. This is a user-reported range only: no per-viewport breakdown, minute-by-minute readings, FPS, skipped-frame counts, adaptive profile, or device/browser metadata were supplied. Keep the benchmark acceptance item open until those fields are measured and recorded.

## Resource guidance
- Run frontend and backend only during early milestones.
- Avoid Docker Desktop, database servers, and model training together on 8 GB RAM.
- Start camera tests at 640x480 if 720p is heavy.
- Load browser inference models only when needed and dispose resources when leaving fitting view.
- Keep camera processing in browser; do not stream frames to FastAPI for the AR loop.
- Measure performance before increasing resolution/model complexity.

## Secrets and data
- Commit `.env.example` with placeholders only.
- Keep `.env`, credentials, tokens, private certificates, customer data, and real RFID inventories out of Git.
- Never put GitHub tokens or API secrets in frontend code.

## Workflow
1. Create a feature branch per sprint/feature (example: `feat/s1-mirror-camera`).
2. Keep commits focused and descriptive.
3. Run frontend build/tests and backend tests before merging.
4. Update the sprint issue and roadmap when scope changes.
5. Prefer small, reviewable pull requests.
