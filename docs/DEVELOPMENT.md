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
npm install
npm run dev
~~~

Open http://127.0.0.1:5173. The Vite development server proxies `/api` requests to the local FastAPI service at http://127.0.0.1:8000.

Production build check:
~~~powershell
npm run build
~~~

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

## Sprint 0 verification
1. Start the API and confirm `/api/health` returns HTTP 200 with `"status": "healthy"`.
2. Start the Vite app and open the local URL.
3. Confirm the header reports API online.
4. Run `npm run build` in `apps/mirror-web`.
5. Run `python -m pytest` in `services/api`.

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
