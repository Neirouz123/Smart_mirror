# SmartFit — Smart Retail Fitting Room

SmartFit is a local-first smart mirror prototype for retail fitting rooms. Sprint 1 delivers a responsive customer interface with a private browser camera preview, synthetic clothing catalog, size/color/stock selection, and a variant-aware shopping bag.

## Current features

- Browse four synthetic products with local embedded thumbnails.
- Filter by tops, bottoms, and outerwear; select product, color, and available size.
- Add variants to a bag, adjust quantities within stock, remove lines, and view subtotal.
- Explicitly start/stop a 640×480 camera preview. Permission, missing/busy device, disconnection, hidden-tab, and cleanup states are handled.
- Local FastAPI health endpoint at `/api/health`.
- Frontend unit and interaction tests. RFID, body tracking, AR overlays, checkout, persistence, and staff assistance are not implemented.

Camera video stays in the browser; the app does not record, upload, or store frames. No physical RFID reader or tags are available or required. Catalog stock and products are synthetic demo data.

## Technology

- Frontend: React 19, TypeScript strict mode, Vite, CSS, Vitest, React Testing Library.
- Backend: Python 3.12, FastAPI, Pydantic.
- Local-only development; no cloud service, paid API, database, Docker, GPU, or RFID hardware required.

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
npm run dev
~~~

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

GitHub Actions run [#3](https://github.com/Neirouz123/Smart_mirror/actions/runs/48998621124) passed both jobs for implementation commit `1bfc40d`. The later acceptance-review fixes have passed locally (TypeScript, 22 frontend tests, production build, pytest, and Ruff); their own CI run must pass before they are marked CI-verified. A real webcam walkthrough and a visual narrow-viewport check have not been completed, so Sprint 1 has not been finally accepted and issue #2 remains open.

## Limitations and roadmap

The catalog is static synthetic data. Camera video is only a mirrored preview; there is no virtual try-on rendering. Cart data is in memory and there is no checkout or payment. No RFID reader or tag integration is implemented. These are intentionally deferred; see [docs/ROADMAP.md](docs/ROADMAP.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for detailed Windows commands and manual walkthrough.
