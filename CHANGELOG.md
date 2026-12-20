# Changelog

All notable changes to **G1516: Mycelium Solenoid** are documented in this file.

## [1.0.0] — 2026-12-20
### Added
- Single-screen 2D HTML5 Canvas/JS arcade engine with subterranean fungal grove visuals and brass/copper solenoid arrays.
- **Level 1 (Tutorial Grove):** Controlled alignment & rhythm phase followed by cycling dormant spore dead-ends and chute balancing.
- **Level 2 (High-Pressure Finale):** Moving dormant spore patrols (including a 3rd surge patrol), cycling lane dead-ends, and competing output chutes (**Chute A** & **Chute B**).
- Procedural Web Audio API synthesizer (`audio.js`) with BPM-synced beat pulse, solenoid thump, ascending harmonic pin-lock chimes, diverter valve click, spore impact, and Flow State shimmer.
- Dual keyboard & mouse controls, clear win/lose/pause overlays, instant restart (`R`), and mute toggle (`M`).
- Persistent best scores per level and overall via `localStorage`.
- SVG favicon, theme-color metadata, keyboard focus-visible styling, and responsive mobile padding.
- BPM-synced chamber border pulse, Flow State aura & callout, supply balance danger pulse, opening tutorial lane labels, and `EARLY`/`LATE`/`PERFECT` rhythm timing feedback.
- Auto-pause on browser tab hide (`visibilitychange`) and dynamic hover cursor on overlays.
- MIT `LICENSE`, `.gitignore`, and complete gameplay/architecture documentation in `README.md`.

### Fixed
- Constrained overlay stat text width to prevent overflow on best-score comparisons.
