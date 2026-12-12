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

## Start the backend
Open a second PowerShell terminal:
~~~powershell
cd $HOME\Documents\Smart_mirror\services\api
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements-dev.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
~~~

If PowerShell blocks activation:
~~~powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\.venv\Scripts\Activate.ps1
~~~

- API docs: http://127.0.0.1:8000/docs
- Health endpoint: http://127.0.0.1:8000/api/health

Run backend smoke tests from `services/api` with the virtual environment active:
~~~powershell
python -m pytest
~~~

Run Python lint checks:
~~~powershell
ruff check .
~~~

## Sprint 1 verification status
Sprint 1 review commit `de39b26` passed GitHub Actions run [#4](https://github.com/Neirouz123/Smart_mirror/actions/runs/48998621124). Frontend typecheck, 22 tests, build, backend pytest, and Ruff passed. The user confirmed manual camera operation and the narrow viewport walkthrough.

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

## Sprint 2 manual pose acceptance (still required)

1. Run `npm run setup:pose-assets`, start the frontend, start the camera, and enable pose tracking. Confirm the status changes through loading/ready to tracking and the skeleton follows the visible person.
2. Confirm alignment with the mirrored video at desktop size and a narrow/mobile viewport. Check the shoulders/hips remain over the corresponding body landmarks after resizing and changing distance from camera.
3. Move out of frame, briefly occlude the torso, then return. Confirm no-pose/low-confidence states clear the overlay and tracking recovers without reload.
4. Stop and restart the camera while pose tracking is active. Confirm the camera indicator releases on stop, and pose tracking initializes once on restart. Toggle pose repeatedly and confirm the worker/resource does not remain active after disabling.
5. Deny or revoke camera permission and test a busy/unavailable camera. Confirm preview errors do not break catalog/cart and tracking can be retried after camera recovery.
6. Open the diagnostics panel and record device model, OS, browser/version, viewport, chosen resolution/target FPS, actual inference duration/FPS, render FPS, skipped frames, and any stalls. Repeat at desktop and narrow viewport; do not infer performance from the configured target rate.
7. Use touch controls on the target device and verify catalog, variant selection, cart, pose toggle, and diagnostics remain usable while inference is active.

The user manually confirmed pose tracking works, landmark alignment at desktop and narrow viewport sizes, leaving/re-entering frame, camera stop/restart during pose tracking, touch interactions, and camera access checks on 2026-12-12. Automated tests use mocked worker/camera data and do not replace a recorded device/browser benchmark. Sprint 2 remains in progress until benchmark details are recorded and the sprint changes pass GitHub Actions.

### User-reported live diagnostics — 2026-12-12

Values transcribed from the user's video of the diagnostics panel while camera video and pose tracking were active (the attached frame shows this live sample):

| Sample | Inference | Inference rate | Browser animation | Skipped frames | Last pose | Input / target | Profile |
|---|---:|---:|---:|---:|---:|---|---|
| 1 | 40.1 ms | 7.8 FPS | 60.1 FPS | 3 | 0.3 s ago | 480×360 / 8 FPS | Standard |
| 2 | 68.4 ms | 7.1 FPS | 60.1 FPS | 1 | 0.2 s ago | 480×360 / 8 FPS | Standard |
| Exact device model / browser version | Not provided |  |  |  |  |  |  |
| CSS viewport size | Not provided |  |  |  |  |  |  |
| Project target OS / memory / GPU class | Windows 11 / 8 GB / integrated graphics |  |  |  |  |  |  |

These are live readings from the user's running camera session, not fabricated or simulated values. The two supplied frames show variation over the session, but do not establish sustained performance or a statistical summary. Exact device/browser metadata, CSS viewport size, and a longer stable-run sample are still needed for a reproducible benchmark.

For the remaining sustained check, warm up tracking for 60 seconds, then keep the camera and pose tracker running for 5 minutes at a fixed viewport. Record inference duration/rate, browser animation rate, and cumulative skipped frames at the start and once per minute; record the increase in skipped frames for each interval. Include the exact device model, Windows version, browser/version, viewport size, input resolution/target FPS, and adaptive profile. Repeat separately at desktop and narrow viewport if both are target configurations. Do not treat the configured target FPS as measured performance.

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
