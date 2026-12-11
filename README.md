# SmartFit — Smart Retail Fitting Room

SmartFit is a business-oriented smart fitting-room platform for clothing retailers. It combines a live camera experience, real-time AR garment overlays, RFID-assisted product identification, a touch-friendly catalog, and retailer operations.

**Current stage:** Sprint 0 implementation — React mirror shell and FastAPI health service scaffolded.  
**Development constraints:** Windows 11, 8 GB RAM, integrated graphics, browser + local backend, free/open-source tools. Architecture is designed to evolve when sponsor-funded hardware and infrastructure become available.

## Customer journey
1. Customer starts a private fitting-room session.
2. Customer sees a live mirrored camera feed.
3. Garments are selected through RFID or the on-screen catalog.
4. Selected garments are rendered as real-time AR overlays.
5. Customer changes products/variants, builds an outfit, and uses a shopping bag.
6. Customer can request staff assistance.

The first AR implementation is landmark-driven 2D overlay, not photorealistic cloth simulation.

## Stack
- Customer mirror: React + TypeScript + Vite.
- Browser vision/rendering: MediaPipe Tasks Vision + Canvas 2D initially.
- Backend: Python + FastAPI.
- Events: REST initially, WebSocket for device events.
- Devices: normalized RFID/presence events; simulator first.
- Data: synthetic fixtures, then SQLite; PostgreSQL only when deployment needs justify it.
- Retailer portal: separate application in a later sprint.

## Repository architecture
~~~text
apps/
  mirror-web/              Customer-facing smart mirror
  retailer-dashboard/      B2B portal (later)
services/
  api/                     FastAPI backend
modules/
  ar-engine/               Pose, tracking, garment assets, rendering
  recommendations/         Catalog-based recommendations (later)
device-gateway/
  contracts/               Normalized device events
  adapters/                RFID and presence adapters
  simulator/               Development simulators
packages/
  contracts/               Shared API/event types
  ui/                      Shared UI components when justified
data/catalog/              Synthetic catalog fixtures
docs/
  ARCHITECTURE.md
  ROADMAP.md
  DEVELOPMENT.md
infra/                      Optional deployment assets (later)
~~~

This is a target structure. Add directories when a sprint needs them; avoid premature scaffolding.

## Principles
- Local-first: no mandatory paid APIs, cloud services, Docker, Redis, or GPU for MVP.
- Keep camera frames in the browser; do not upload/store video by default.
- Hide vendor-specific hardware behind device adapters.
- Benchmark actual FPS, inference time, and interaction latency.
- Prioritize business validation and a complete customer journey.
- Deliver a demonstrable increment every sprint.

## Documentation
- [Architecture](docs/ARCHITECTURE.md)
- [Sprint roadmap](docs/ROADMAP.md)
- [Windows development guide](docs/DEVELOPMENT.md)

## GitHub sprint tracking
- [Sprint 0](https://github.com/Neirouz123/Smart_mirror/issues/1)
- [Sprint 1](https://github.com/Neirouz123/Smart_mirror/issues/2)
- [Sprint 2](https://github.com/Neirouz123/Smart_mirror/issues/3)
- [Sprint 3](https://github.com/Neirouz123/Smart_mirror/issues/4)
- [Sprint 4](https://github.com/Neirouz123/Smart_mirror/issues/5)
- [Sprint 5](https://github.com/Neirouz123/Smart_mirror/issues/6)
- [Sprint 6](https://github.com/Neirouz123/Smart_mirror/issues/7)
- [Sprint 7](https://github.com/Neirouz123/Smart_mirror/issues/8)

See docs/ROADMAP.md for sprint milestones and acceptance criteria. Sprint 0 now includes the initial runnable frontend and backend scaffolding. See [Local Development Guide](docs/DEVELOPMENT.md) for exact Windows commands.
