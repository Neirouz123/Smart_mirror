# SmartFit Delivery Roadmap

Sprint length is a planning assumption (roughly 1–2 weeks for a solo developer), not a fixed deadline. Re-estimate after implementation and device benchmarks.

## Release gates
- **Prototype MVP:** one mirror, one customer session, local catalog, browser camera, body tracking, 2D garment overlay, RFID simulator, and shopping flow.
- **Retail demo:** stable end-to-end flow, repeatable demo data, privacy controls, measured performance, and retailer-facing product story.
- **B2B pilot:** tenant/store separation, retailer catalog workflow, device onboarding, monitoring, and real hardware.
- **Commercial scale:** deployment automation, security review, support operations, analytics, validated multi-store architecture.

## Sprint 0 — Repository and development foundation
**Goal:** reproducible development baseline.
**Milestones:** M0.1 repository conventions/architecture; M0.2 React + TypeScript + Vite app; M0.3 FastAPI health endpoint; M0.4 Windows setup and environment template; M0.5 lint/format/smoke tests.
**Acceptance:** clean clone starts from documented Windows commands; frontend loads; GET /api/health is healthy; no paid service/GPU/Docker/database required; no secrets or real customer/RFID data committed.
**GitHub:** [Issue #1](https://github.com/Neirouz123/Smart_mirror/issues/1)

## Sprint 1 — Smart mirror UI and camera lifecycle
**Status: COMPLETE.** Acceptance-review commit `de39b26` passed [GitHub Actions run #4](https://github.com/Neirouz123/Smart_mirror/actions/runs/49002319441) (frontend and backend jobs). Frontend typecheck, 22 tests, and production build passed; backend pytest and Ruff passed. The user manually confirmed camera operation and the narrow viewport walkthrough. Sprint 1 acceptance criteria are satisfied.
**Goal:** customer-facing mirror and catalog flow.
**Milestones:** responsive mirror; explicit camera start/stop and recovery; typed synthetic products with size/color/stock; category filtering and selection; variant-aware bag; health status; automated frontend tests.
**Acceptance:** camera tracks released on stop/unmount; permission/missing/busy/disconnect states handled; stock-aware catalog/cart work; API status visible; no video upload/storage; usable at laptop and narrow viewport. Physical RFID and virtual try-on remain later work.
**GitHub:** [Issue #2](https://github.com/Neirouz123/Smart_mirror/issues/2)

## Sprint 2 — Browser computer vision and body tracking
**Status: IMPLEMENTED; ACCEPTANCE IN PROGRESS.** Browser-local MediaPipe Pose Landmarker Lite runs in a dedicated worker with a landmark canvas, confidence/no-pose/error states, adaptive fallback, and diagnostics.
**Verified follow-up:** commit `a55a462` passed [GitHub Actions run #7](https://github.com/Neirouz123/Smart_mirror/actions/runs/49028698592), both jobs green (frontend: typecheck, 51 tests, build; backend: pytest, Ruff). The user confirmed tracking, desktop/narrow alignment, leaving/re-entering frame, camera stop/restart, touch interactions, and camera access checks. Two live diagnostic snapshots were 40.1 ms / 7.8 inference FPS and 68.4 ms / 7.1 inference FPS, both with 60.1 browser animation FPS at 480×360 and standard profile.
**Manual follow-up:** the user reports that brief torso occlusion/recovery and desktop/narrow viewport benchmark checks worked. Inference was reported between 32 and 69 ms. Exact laptop/CPU/RAM, Windows build, browser/version, viewport sizes, per-interval FPS, browser animation FPS, skipped frames, and profile were not recorded, so the benchmark acceptance item remains pending. Person segmentation is optional and remains deferred; it is not needed for core pose tracking.
**Lifecycle hardening:** disposal now waits for pending model initialization, closes any model that resolves after disposal begins, acknowledges cleanup only after the model is closed, and prevents stale initialization/inference from reviving the worker. Deterministic lifecycle regression coverage and full project validation are in progress; this does not complete the sustained benchmark gate.
**Goal:** detect and track one customer.
**Milestones:** M2.1 MediaPipe Pose Landmarker; M2.2 landmark canvas; M2.3 coordinate normalization for mirrored/resized video; M2.4 confidence/no-pose/person-exit states; M2.5 FPS/inference/dropped-frame measurements; M2.6 segmentation if resource budget allows.
**Acceptance:** landmarks align at supported viewports; brief occlusion/person exit does not crash; inference does not block UI; benchmark records device/browser/resolution/settings/FPS/latency; fallback documented. Configuration targets alone do not satisfy the benchmark requirement.
**GitHub:** [Issue #3](https://github.com/Neirouz123/Smart_mirror/issues/3)

## Sprint 3 — 2D AR garment rendering
**Status: COMPLETE.** Two original local SVG assets, typed per-product garment metadata, normalized-landmark geometry, time-aware smoothing, separate canvas rendering, product/color switching, unsupported-item fallback, and tracking-loss clearing are implemented. One requestAnimationFrame loop interpolates between pose updates and is cancelled on tracking loss or cleanup. Frontend validation passed (81 tests across 11 files, typecheck, and production build); backend pytest and Ruff passed. The user confirmed live garment movement, tracking-loss clearing/reacquisition, and behavior at narrow and wide viewport sizes. Shirt/tee and color switching preserved tracking. Flat 2D silhouettes and lack of arm occlusion remain documented limitations. The M3.6 feasibility investigation found that the available MediaPipe pose segmentation mask represents the person but does not label arms separately from the torso, so it cannot by itself composite the garment behind arms. Keep mask output disabled: forwarding and compositing masks adds CPU, memory, and worker transfer cost on the target 8 GB integrated-graphics laptop without solving arm separation. Revisit occlusion as a separately scoped feature if a suitable arm/torso segmentation source and measured performance budget become available. The sustained pose performance benchmark remains tracked under Sprint 2.
**Goal:** garment overlay follows body movement.
**Milestones:** M3.1 transparent asset requirements/licensing; M3.2 garment anchor metadata; M3.3 first top placement; M3.4 smoothing/scaling/rotation; M3.5 garment switching/category layouts; M3.6 foreground occlusion investigation.
**Acceptance:** one top follows shoulder/torso landmarks; overlay remains registered during small movements; switching does not restart tracking; low-confidence pose hides/freezes overlay; limitations documented.
**GitHub:** [Issue #4](https://github.com/Neirouz123/Smart_mirror/issues/4)

## Sprint 4 — RFID and device-event integration
**Status: COMPLETE; final walkthrough confirmed by the user.** The normalized Pydantic event contract, development-gated simulator ingress, single-mirror WebSocket, three catalog-backed synthetic tag mappings, TypeScript message validation, bounded reconnect, duplicate/stale-event handling, unknown-tag feedback, and touchscreen selection ownership are implemented. A positive monotonic sequence orders events per reader, including equal timestamps, while stale events and losses for an older tag are ignored. The user confirmed that live camera, pose tracking, garment preview, and RFID-driven product switching work together. No physical RFID hardware is connected. Sprint 2's sustained pose benchmark remains pending and is separate.
**Goal:** physical-item detection selects a catalog variant through replaceable device contract.
**Milestones:** M4.1 normalized tag_detected/tag_lost schemas; M4.2 RFID simulator; M4.3 tag-to-variant mapping; M4.4 WebSocket events to mirror; M4.5 debounce/duplicate/unknown-tag handling; M4.6 touchscreen fallback.
**Acceptance:** simulated tag selects variant; unknown tags recover gracefully; duplicate reads do not duplicate cart items; UI survives disconnect; physical reader can implement same contract.
**GitHub:** [Issue #5](https://github.com/Neirouz123/Smart_mirror/issues/5)

## Sprint 5 — Complete customer fitting and shopping journey
**Status: COMPLETE; user-confirmed manual acceptance passed.** Session lifecycle, outfit replacement, variant selection, session cart, assistance request/cancel/resolve, deterministic complementary recommendations, inactivity timeout, and cleanup are implemented. The user completed the end-to-end live walkthrough successfully. Frontend typecheck, tests, production build, backend pytest, and Ruff passed in CI. Issue #6 is closed.
**Goal:** coherent end-to-end retail experience.
**Milestones:** M5.1 start/end sessions; M5.2 outfit selection/replacement; M5.3 size/color/variant selection; M5.4 session cart; M5.5 request assistance; M5.6 catalog-driven complementary suggestions; M5.7 idle timeout/reset.
**Acceptance:** customer can start/use/end without developer tools; RFID and touchscreen share session state; cart totals consistent; assistance creates staff-visible demo event; reset clears transient state; recommendations are explainable catalog rules.
**GitHub:** [Issue #6](https://github.com/Neirouz123/Smart_mirror/issues/6)


## Sprint 6 — Retailer dashboard and B2B foundations
**Goal:** retailer configures and understands a pilot mirror.
**Milestones:** M6.1 retailer/store/mirror tenancy; M6.2 authenticated roles; M6.3 product/variant management; M6.4 RFID mapping management; M6.5 mirror status/assistance view; M6.6 privacy-preserving aggregated metrics.
**Acceptance:** retailer manages catalog; store users only access authorized data; mirror credentials revocable; analytics minimize personal data; tenant isolation tested.
**GitHub:** [Issue #7](https://github.com/Neirouz123/Smart_mirror/issues/7)

## Sprint 7 — 3D virtual try-on MVP
**Goal:** add the first browser-based 3D garment preview while preserving the existing 2D renderer as a fallback.
**Milestones:** M7.1 evaluate a lightweight browser renderer (Three.js candidate; benchmark before committing); M7.2 define a licensed, optimized GLB/GLTF garment asset contract; M7.3 load one local 3D garment; M7.4 align it to the existing pose/body coordinate representation; M7.5 support basic transform, garment switching, tracking-loss handling, and cleanup; M7.6 implement explicit fallback to 2D for unsupported assets or renderer/performance failure.
**Acceptance:** one licensed local 3D garment follows the tracked torso during basic movement; tracking loss/recovery is safe; camera/pose are not restarted; 2D fallback remains reliable; performance, frame time, asset size, and memory behavior are measured on the target 8 GB integrated-graphics laptop. No cloth physics, exact fit, or validated sizing claims in this sprint.
**GitHub:** [Issue #9](https://github.com/Neirouz123/Smart_mirror/issues/9)

## Sprint 8 — 3D fitting quality, garment behavior and optimization
**Goal:** improve alignment, visual quality, and runtime performance after the 3D MVP is proven.
**Milestones:** M8.1 alignment/calibration across supported camera distances and viewports; M8.2 evaluate body-shape/measurement inputs and document uncertainty; M8.3 investigate depth ordering/occlusion where a reliable performant signal exists; M8.4 evaluate lightweight garment deformation (cloth physics remains optional and benchmark-gated); M8.5 improve lighting/materials/shadows; M8.6 optimize assets, textures, draw calls, loading, and renderer lifecycle; M8.7 add repeatable visual and performance validation.
**Acceptance:** alignment is repeatable in documented conditions; occlusion/deformation is enabled only when measured quality and performance justify it; 3D remains responsive on target hardware; 2D fallback and all existing camera/pose/RFID/session flows remain intact; limitations are explicit and no exact-fit claims are made without real-garment validation.
**GitHub:** [Issue #10](https://github.com/Neirouz123/Smart_mirror/issues/10)

## Sprint 9 — Pilot readiness, privacy, reliability and hardware
**Goal:** prepare a sponsor-backed in-store pilot after retailer foundations and 3D work are stable.
**Milestones:** M9.1 physical RFID reader adapter; M9.2 camera/display/two-way-mirror evaluation and calibration; M9.3 structured logs, health monitoring, and recovery; M9.4 privacy notice, consent, retention, and deletion; M9.5 long-session/network/device-disconnect tests; M9.6 authenticated staff access and secure device onboarding/revocation; M9.7 repeatable store installation/update; M9.8 retailer acceptance and pilot feedback.
**Acceptance:** hardware selected against sponsor budget and measured compatibility; physical reader tested through the existing adapter contract; recovery is safe; no video recording by default; staff/device endpoints protected before network exposure; deployment repeatable; retailer pilot metrics agreed; 3D performance and limitations documented on actual pilot hardware.
**GitHub:** [Issue #8](https://github.com/Neirouz123/Smart_mirror/issues/8)


## Stretch backlog
Advanced cloth simulation (only if hardware budget permits); multi-person and multi-camera; validated sizing against real garments and fit studies; advanced AI recommendations; POS/ERP/inventory integrations; cloud fleet management; A/B testing and conversion attribution; accessibility, localization, and retailer branding.

## Definition of Done
1. Acceptance criteria demonstrated.
2. Loading, empty, and error states handled.
3. Tests or reproducible manual test exist.
4. Setup/configuration docs updated.
5. No secrets or real customer data committed.
6. Limitations and performance measurements recorded.
