# SmartFit — Smart Retail Fitting Room

SmartFit is a local-first smart mirror prototype for retail fitting rooms. Sprint 1 provides the responsive catalog and camera preview. Sprint 2 adds opt-in, browser-local single-person pose tracking. Sprint 3 adds a first 2D garment preview using that existing pose output.

## Current features

- Browse four synthetic products with local embedded thumbnails.
- Filter by tops, bottoms, and outerwear; select product, color, and available size.
- Add variants to a bag, adjust quantities within stock, remove lines, and view subtotal.
- Explicitly start/stop a 640×480 camera preview. Permission, missing/busy device, disconnection, hidden-tab, and cleanup states are handled.
- Opt-in pose tracking runs MediaPipe Pose Landmarker in a dedicated worker, using the locally hosted Lite model and WASM. It shows 33 landmarks, confidence/no-pose/error states, and timing/FPS diagnostics.
- Opt-in 2D try-on draws local SVG silhouettes for the linen shirt and cotton tee over the tracked torso. Variant color tints the selected garment; unsupported products show a fallback. Switching products keeps the camera and pose worker running.
- Local FastAPI health endpoint at `/api/health`.
- Frontend unit and interaction tests. RFID, checkout, persistence, and staff assistance are not implemented.

Camera video and derived landmarks stay in the browser; the app does not record, upload, or store frames or landmarks. MediaPipe Tasks may send usage/performance telemetry to Google; see its [privacy notice](https://developers.google.com/mediapipe/solutions/vision/pose_landmarker/web_js#usage_tracking). The application itself does not make network requests for inference after setup. No physical RFID reader or tags are available or required. Catalog stock and products are synthetic demo data.

## Technology

- Frontend: React 19, TypeScript strict mode, Vite, CSS, Vitest, React Testing Library.
- Backend: Python 3.12, FastAPI, Pydantic.
- No application cloud service, paid API, database, Docker, GPU, or RFID hardware is required. MediaPipe library telemetry is disclosed above.

## Repository structure

~~~text
apps/mirror-web/       React fitting-room interface
services/api/          FastAPI health service and tests
docs/                  Architecture, roadmap, and Windows development guide
.github/workflows/     Frontend and backend CI
~~~

## Windows setup

Install Node.js 22 LTS, Python 3.12, and Git. From PowerShell:

~~~powershell
git clone https://github.com/Neirouz123/Smart_mirror.git
cd Smart_mirror
~~~

Frontend (one terminal):

~~~powershell
cd apps/mirror-web
npm ci
npm run setup:pose-assets
npm run dev
~~~

The setup command downloads the Apache-2.0 Lite model once and verifies its SHA-256 before placing it under `public/models/`. The pinned module-mode WASM loader source is bundled into the worker and loaded from a Blob URL; Vite serves its matching binary as a local asset. This avoids Vite transforming MediaPipe's generated loader and uses the loader's ES module factory supported by module workers. The model directory is ignored by Git. Keep the model available locally when running the app. The Lite model is 5.8 MB; details and license are in the [model card](https://huggingface.co/litert-community/MediaPipe-PoseLandmarker-Lite). Pose processing uses `VIDEO` mode, one pose, and CPU inference; segmentation is disabled. The initial sample target is 8 FPS at 480×360 and drops to 5 FPS at 320×240 after repeated slow inferences. These are configuration targets, not measured device performance.

Open http://127.0.0.1:5173. Camera use requires localhost or another secure browser context.

Backend (a second terminal from repository root):

~~~powershell
cd services/api
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements-dev.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
~~~

API docs: http://127.0.0.1:8000/docs. Health: http://127.0.0.1:8000/api/health.

## Checks

From `apps/mirror-web`:

~~~powershell
npm run typecheck
npm test
npm run build
~~~

From `services/api` with the virtual environment active:

~~~powershell
python -m pytest
ruff check .
~~~

CI runs these checks on GitHub Actions. A successful local run does not imply a remote CI run.

## Acceptance review status

GitHub Actions run [#4](https://github.com/Neirouz123/Smart_mirror/actions/runs/49002319441) passed both jobs for acceptance-review commit `de39b26`. Frontend checks passed (typecheck, 22 tests, production build); backend checks passed (pytest, Ruff). The user confirmed that webcam operation and the narrow viewport walkthrough work. Sprint 1 acceptance is complete.

Sprint 2 pose tracking and Sprint 3 2D garment preview are implemented. Sprint 3 acceptance remains in progress until live overlay alignment and animation-frame behavior are checked on the target camera; the silhouette is a 2D preview, not realistic fitting. GitHub Actions run [#9](https://github.com/Neirouz123/Smart_mirror/actions/runs/49040243241) passed both jobs for the current pre-finalization commit `b0f3ab4` (frontend typecheck/tests/build and backend pytest/Ruff). Earlier user-reported pose checks and benchmark snapshots are documented in [the development guide](docs/DEVELOPMENT.md); sustained performance and complete device/browser metadata remain outstanding. Configured FPS targets are not measured results.

Pose worker shutdown now waits for asynchronous model initialization to settle, closes any late-created model before acknowledging disposal, and ignores stale startup/inference messages. Deterministic regression tests cover initialization/disposal races, initialization failure, repeated disposal, post-disposal messages, and rapid tracking cancellation/retry. The sustained performance benchmark remains pending.

## Limitations and roadmap

Implemented locally in the browser: camera preview, pose tracking, 2D garment overlay for two tops, garment/color selection, and camera-frame processing without application uploads. The catalog is synthetic. Not implemented: realistic 3D clothing simulation, fabric physics, advanced arm/body occlusion, RFID integration, real retail inventory, or checkout/payment. Cart data is in memory. See [docs/ROADMAP.md](docs/ROADMAP.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for detail.

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for detailed Windows commands and manual walkthrough.
