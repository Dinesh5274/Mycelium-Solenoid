# G1516: Mycelium Solenoid

A single-screen 2D HTML5 Canvas/JS pulse-driven arcade game set inside subterranean fungal groves.

## Overview
- **Genre:** Arcade
- **Difficulty:** Hard
- **Core Mechanic:** Hyphae-network solenoid (pulse-driven arcade)

Pulse magnetic plungers inside hyphae-network solenoid arrays to actuate pin-locks in rapid rhythmic sequences, steer clear of dormant spore dead-ends, and balance supply throughput between two competing output chutes (**Chute A: Spore Cap** and **Chute B: Root Sap**).

## Levels
1. **Level 1 — Tutorial Grove**
   - Controlled tutorial room: master basic solenoid alignment and rhythmic pin-lock sequences while dormant spore dead-ends sit sealed.
   - Mid-stage warning transitions into cycling dormant spore dead-ends and gentle chute drain.
2. **Level 2 — High-Pressure Finale**
   - Combines cycling lane spore dead-ends with moving dormant spore patrols across horizontal tracks (plus a 3rd surge patrol in the final stretch).
   - Both competing output chutes drain actively under pressure—avoid starvation (`0%`) and sustained overpressure (`100%`).

## Controls
| Action | Keyboard | Mouse |
| --- | --- | --- |
| Align Solenoid Lane | `←` / `→`, `A` / `D`, or `1`–`4` | Hover over a lane |
| Pulse Magnetic Plunger | `Space`, `Enter`, `W`, or `↑` | Left-click a lane |
| Route Chute `A ↔ B` | `Q` (A), `E` (B), `S`, `↓`, `Shift`, or `Tab` | Right-click, or click Chute A / Chute B / Diverter Valve |
| Restart Level | `R` | Click `↻` HUD button |
| Pause / Resume | `P` or `Esc` | — |
| Mute / Unmute Audio | `M` | Click `♪` HUD button |

## Scoring, Flow State & Ranks
- **Perfect hit:** `200 × combo multiplier` (max `×5`) — launches a full supply orb to the active chute.
- **Early / Late hit:** `120 × combo multiplier` — still actuates the pin-lock and feeds throughput.
- **Sequence Lock bonus:** Completing the final pin-lock in a rhythmic sequence grants `+150 × multiplier`.
- **Flow State (`4+` combo):** Plays a harmonic shimmer, illuminates the chamber border, and slows chute drain by `15%`.
- **Ranks (overall across both stages):**
  - `S`: Accuracy `≥ 92%` and `0` spore dead-end hits
  - `A`: Accuracy `≥ 80%`
  - `B`: Accuracy `≥ 64%`
  - `C`: Stage completion

## Run Locally
Open `index.html` directly in any modern browser, or serve the folder locally:

```bash
python -m http.server 8765
```

Then visit `http://localhost:8765/`.

## Files
- `index.html` — Single-screen canvas shell with SVG favicon and metadata
- `style.css` — Responsive framing, focus ring, & subterranean brass/teal theme
- `audio.js` — Procedural Web Audio API synthesizer (BPM pulse, solenoid SFX, Flow State chime)
- `game.js` — Complete 2D Canvas engine, sprites, collisions, HUD, localStorage best scores, Level 1 & Level 2 logic

## Implementation Highlights
- **Single-screen 2D Canvas** (`1280 × 720` logical resolution, scaled cleanly to any viewport).
- **Custom state variables** tracked in a unified `state` object (carriage alignment, diverter valve angle/direction, chute levels, BPM clock, Flow State, cumulative stats, and `localStorage` best scores).
- **Sprite collisions:** Plunger-head sweep rect vs. cycling/moving dormant spore circles, plunger vs. rhythmic pin-locks, and traveling supply orbs vs. Chute A / Chute B intake mouths.
- **Quality-of-life:** Auto-pauses when switching browser tabs, displays `EARLY`/`LATE`/`PERFECT` rhythm feedback, dynamic hover cursor, and instant restart (`R`).
