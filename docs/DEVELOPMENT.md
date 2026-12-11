# Local Development Guide

## Target environment
Windows 11, Node.js LTS compatible with Vite, Python 3.11/3.12 64-bit, Git, VS Code recommended, 8 GB RAM, integrated graphics. Early setup avoids Docker, PostgreSQL, Redis, cloud services, and local GPU models.

## Verify prerequisites
~~~powershell
node --version
npm --version
py --version
git --version
~~~

Installers: https://nodejs.org/ | https://www.python.org/downloads/windows/ | https://git-scm.com/downloads/win | https://code.visualstudio.com/

## Clone
~~~powershell
cd $HOME\Documents
git clone https://github.com/Neirouz123/Smart_mirror.git
cd Smart_mirror
code .
~~~

## Frontend
~~~powershell
npm create vite@latest apps/mirror-web -- --template react-ts
cd apps/mirror-web
npm install
npm install lucide-react
npm run dev
~~~
Open the local URL printed by Vite (normally http://localhost:5173). Modern browsers allow camera access on localhost. Request permission after a user action and stop all tracks when camera is turned off.

## Backend
Open a second PowerShell terminal:
~~~powershell
cd $HOME\Documents\Smart_mirror\services\api
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install fastapi "uvicorn[standard]"
~~~
If PowerShell blocks activation:
~~~powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\.venv\Scripts\Activate.ps1
~~~
Start API:
~~~powershell
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
~~~
API docs: http://127.0.0.1:8000/docs  
Health: http://127.0.0.1:8000/api/health

## Resource guidance
- Run frontend and backend only during early milestones.
- Avoid Docker Desktop, database servers, and model training together on 8 GB RAM.
- Start camera tests at 640x480 if 720p is heavy.
- Load browser inference models only when needed and dispose resources when leaving fitting view.
- Keep camera processing in browser; do not stream frames to FastAPI for AR loop.
- Measure performance before increasing resolution/model complexity.

## Secrets and data
- Commit .env.example with placeholders only.
- Keep .env, credentials, tokens, private certificates, customer data, and real RFID inventories out of Git.
- Never put GitHub tokens or API secrets in frontend code.

## Workflow
1. Create feature branch per sprint/feature (example: feat/s1-mirror-camera).
2. Keep commits focused and descriptive.
3. Run frontend build/tests and backend tests before merging.
4. Update sprint issue and roadmap when scope changes.
5. Prefer small, reviewable pull requests.
