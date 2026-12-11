# ArchHound Simulator

**Find the blockage. Fire one cannon.**
An interactive, seeded simulator of ArchHound, a closed-loop controller that clears arches in bulk-material hoppers. It is compared head to head against four other control strategies.

![ArchHound landing page](docs/landing.jpg)

| Simulator, Idealised: side-by-side, synchronized playback | Simulator, Realistic mode |
|---|---|
| ![Simulator](docs/simulator.jpg) | ![Realistic simulator](docs/simulator-realistic.jpg) |

> **Live demo:** [om280.github.io/ArchHound/](https://om280.github.io/ArchHound/)
> **Reduced-order model.** This is not DEM or FEM. Wall waves, arches and discharge are modelled with simple physical laws so that thousands of seeded trials run in seconds in the browser. See [What is modelled](#what-is-modelled).

---

## The idea

Silos and hoppers jam when material bridges across the cone ("arching"). Plants mount air cannons on the wall and either fire them on a timer or fire them all when flow stops. Both waste air and hammer the vessel.

ArchHound closes the loop:

| Step | What happens |
|---|---|
| **CALIBRATE** | Each cannon fires small known pulses. Wall vibration sensors record them, and the controller fits the vessel's wave speed plus per-sensor and per-cannon timing offsets (least squares). It keeps each cannon→sensor arrival as a baseline. |
| **SENSE** | The controller watches the discharge load cell. When flow first dips, it fires one round of low-energy interrogation pulses. If the wall signature confirms an arch (Δχ² > 20 against a no-blockage fit), it acts at once instead of waiting out the load-cell rule (flow < 60% for 1 s). |
| **LOCALIZE** | An arch adds delay to wall paths that pass near it. The controller measures each path's arrival with an envelope matched filter, subtracts the calibrated baseline, and fits the extra delays over a 48×28 grid on the wall. The result is a posterior map of where the arch is. |
| **ACTUATE** | It fires the cannon with the highest expected break probability under that posterior, or the best two when no single cannon reaches 70%. |
| **MEASURE** | It waits 1.5 s and checks whether flow has recovered (> 80% of nominal). |
| **ADAPT** | If flow has not recovered, the controller treats the miss as evidence: it down-weights the places where that shot should have worked, re-interrogates and escalates (another cannon, then fan-out, then all cannons). |

## Controllers compared

| | Strategy | Notes |
|---|---|---|
| A | Fixed timer | Fires cannons in sequence. The interval is grid-searched for best time to clear on separate tuning seeds. |
| B | Detect → fire all | Fires every cannon on the shared load-cell rule, then retries once all tanks have recharged. |
| C | Detect → one cannon, nominal | Localizes once with textbook wave speed (no calibration) and fires the nearest cannon. Open loop. |
| D | **ArchHound** | The full loop above. |
| E | ArchHound without calibration | Same loop with calibration switched off (ablation). Early wall confirmation is disabled for it, because without a learned baseline its no-blockage evidence has a median of about 37, versus about 1 for the calibrated controller. It cannot tell an arch from its own model error. |

### Fairness rules

- Every controller sees the same scenario, the same load-cell rule and the **same random draws**. Sensor noise is keyed by (seed, step, cannon, sensor) and arch-break rolls by (seed, step, cannon, arch), so two controllers that fire the same pulse at the same moment get bit-identical outcomes. A unit test enforces this.
- **How each parameter was set:**
  - **Tuned on tuning seeds kept apart from the evaluation seeds:**
    - The timer interval (A), grid-searched for best mean time to clear on each preset's own tuning seeds, the failure preset included.
    - Fire-all's (B) retry wait, tuned on the clean preset. Any value from 1 to 10 s gives identical results: its tail comes from the shared air header refilling four empty tanks, not from the wait.
    - ArchHound's fan-out threshold (0.7), tuned on the clean preset.
  - **Set from a measured distribution:** ArchHound's early-confirmation gate (Δχ² > 20), taken from the no-signature evidence distribution on the clean and noisy presets.
  - **Set by hand while developing:** ArchHound's MEASURE window (1.5 s), the early-dip trigger (flow < 85%), interrogation energy and repetitions, and calibration repetitions. All physics constants are shared by every controller.
  - **Never tuned for any controller:** the failure preset (beyond the timer's grid search) and the physics.
- Air is counted for everyone. ArchHound's interrogation pulses are included in its operating air. Its calibration is a one-off commissioning cost (2.9 Nm³) and is reported separately, never hidden.

## Results

Monte Carlo, 200 seeded trials per preset. Each trial places the arch at a random position on the cone and scales the noise by 0.75–1.25×. Time to clear runs from arch onset to the start of sustained recovery (flow > 80% for 3 s). Run it yourself on the **Lab** page.

**Clean wall**

| Controller | Median time to clear | Mean | Recovered | Firings per clear | Operating air (Nm³) | Median localization error |
|---|---|---|---|---|---|---|
| A Timer (4 s) | 4.65 s | 7.68 s | 98.5% | 12.2 | 10.80 | — |
| B Fire-all | 1.70 s | 5.35 s | 99.0% | 4.7 | 4.16 | — |
| C Nominal | 3.25 s | 9.26 s | 96.5% | 2.4 | 2.76 | 2.02 m |
| **D ArchHound** | **0.75 s** | 4.91 s | 99.0% | 2.9 | 5.89 (+2.9 one-off) | **0.14 m** |
| E No calibration | 2.00 s | 4.74 s | 100% | 2.9 | 4.86 | 2.02 m |

**Median time to clear, every preset**

| Preset | Timer | Fire-all | Nominal | ArchHound | No-cal |
|---|---|---|---|---|---|
| Clean wall | 4.65 s | 1.70 s | 3.25 s | **0.75 s** | 2.00 s |
| Noisy plant | 4.65 s | **1.70 s** | 3.25 s | 1.95 s | 1.95 s |
| Partial arch | 2.45 s | **1.80 s** | 2.10 s | 2.05 s | 2.05 s |
| Two blockages | 8.65 s | **1.70 s** | 7.80 s | 2.00 s | 3.80 s |
| Sensor failure + heavy noise | 4.65 s | **1.70 s** | 4.55 s | 2.00 s | 2.00 s |

**What the numbers say**

- ArchHound localizes the arch to about 0.14 m on a clean wall. Without calibration the error is about 2 m, so calibration is what makes localization work.
- With good sensing, ArchHound confirms the arch from the wall before the load cell can. It clears in a median 0.75 s, against 1.70 s for detect-then-fire-all, with about 40% fewer firings per clear.
- It beats the tuned timer and the uncalibrated single-cannon strategy everywhere.
- Detect-then-fire-all is a strong baseline. Once noise rises, the early confirmation fires less often, and fire-all matches or slightly beats ArchHound on median time to clear (by about 0.25 s, the cost of one interrogation round). With two arches it is clearly faster.
- In this model fire-all also uses less operating air than ArchHound in every preset. The interrogation pulses (8 pilot pulses per round) cost more than they save.

### Known limitation: sensor failure + heavy noise

With two of the six sensors dead and very high noise, the wall signals are too weak to confirm or locate the arch. ArchHound falls back to the slower load-cell rule and has to guess which cannon to fire, while detect-then-fire-all needs no localization.
Measured over 200 trials:
- **Median time to clear:** fire-all 1.70 s, ArchHound 2.00 s.
- **Mean time to clear:** ArchHound 5.05 s, fire-all 5.35 s, which is about even.
- **Median localization error:** 5.7 m, essentially no information.

This preset is shown as a normal preset in the app and is never tuned.

## Realistic mode

The simulator has two modes, switchable in the Simulator and the Lab (`V` in the simulator, `?real=1` in the URL). **Idealised** is the default and is what every table above uses. **Realistic** adds non-ideal plant effects and, in the 3D view, a photoreal industrial look:

- **Sensors:** correlated low-frequency noise and occasional impulsive spikes from nearby machinery; valve timing jitter on every shot.
- **Wave medium:** wave speed drifts about 2% (1 sigma) between calibration and operation, and fill falls as material discharges, so the learned calibration goes slightly stale.
- **Cannons:** about 12% unit-to-unit energy variation.
- **Arches:** varying cohesion; a full arch can break only partway; a freed arch can re-form at the same spot (up to twice).
- **Load cell:** extra lag, slow zero drift, higher noise, and a disturbance after every clearing shot.

None of these constants were tuned for or against any controller; the timer interval is re-tuned for this mode on its own tuning seeds like everywhere else. Realistic numbers are not comparable with idealised ones and are never mixed in one table.

Median time to clear, 200 trials, **Realistic mode**:

| Preset | Timer | Fire-all | Nominal | ArchHound | No-cal |
|---|---|---|---|---|---|
| Clean wall | 4.65 s | **1.95 s** | 7.95 s | 2.20 s | 2.25 s |
| Noisy plant | 4.65 s | **1.95 s** | 12.40 s | 3.85 s | 3.80 s |
| Partial arch | 2.45 s | **2.15 s** | 3.55 s | 2.40 s | 2.45 s |
| Two blockages | 12.65 s | 24.70 s | 19.50 s | **4.45 s** | 23.30 s |
| Sensor failure + heavy noise | 4.65 s | **1.95 s** | 13.70 s | 3.85 s | 3.85 s |

What changes: every controller gets slower and recovers less often, because re-arching and partial breaks are hard on everyone. ArchHound's median localization error on a clean wall grows from 0.14 m to 0.51 m, since its calibration drifts, and it uses about twice the air of fire-all. Fire-all wins the median in four of five presets. The exception is **two blockages**, where ArchHound is clearly ahead (4.45 s against 24.7 s for fire-all), because fire-all empties every tank into the first arch and then waits for the shared header to refill. On mean time to clear the clean preset is close (ArchHound 10.5 s, fire-all 12.0 s).

## What is modelled

- **Geometry:** a cylinder plus a truncated cone. Distances run along the wall, found by unrolling the cylinder to a rectangle and the cone to an annular sector, minimizing over the seam crossing, and wrapping around the outlet hole. They are tested against a brute-force mesh shortest path.
- **Wall waves:** Gabor pulses at 50 kHz sampling.
  - Speed depends on fill level.
  - Attenuation and dispersion (pulses widen with distance).
  - Per-sensor mounting delay and gain, per-cannon trigger latency.
  - Timing jitter and additive noise; dead sensors.
  - An arch adds delay and damping to paths, scaled by the excess path length through it.
- **Measurement:** envelope matched filter with sub-sample peak and an SNR gate.
- **Discharge:**
  - Arch states are free, partial (40% flow) or full (no flow); hopper response τ = 0.4 s; the load cell adds 2% noise.
  - A shot breaks an arch with probability `1 − exp(−k·E·exp(−d/1 m))`, where `d` is the distance along the wall.
  - Tanks recharge from a shared header: one empty tank refills in 6 s.
- **Not modelled:** particle mechanics (no DEM), structural vibration modes (no FEM), rat-holing, re-arching, temperature, moisture, and real cannon nozzle dynamics. All constants are plausible values, not fitted to a real plant.

## Architecture

```
src/
├─ sim/              pure TypeScript, deterministic, no DOM
│  ├─ rng.ts            keyed random streams (scenario / noise / arch / load cell)
│  ├─ geometry.ts       wall coordinates, distance along the wall, localization grid
│  ├─ waves.ts          pulse synthesis, matched-filter arrival picking
│  ├─ calibration.ts    least-squares wave speed + offsets, dead-sensor detection
│  ├─ localize.ts       delay-map and TDOA grid search → posterior + evidence
│  ├─ controllers.ts    the five controllers as generators over one Plant interface
│  ├─ run.ts            plant + time loop → RunResult (events + traces)
│  ├─ batch.ts          Monte Carlo trials, tuning, sweeps, summaries
│  └─ *.test.ts         Vitest: geometry, calibration, localization, determinism, fairness
├─ worker/           Web Worker pool; all simulation runs off the main thread
├─ scene/, components/sim/, pages/Simulator.tsx   3D simulator + side-by-side playback
├─ landing/, fx/, pages/Landing.tsx               landing page, sensor-field background, cursor ripple
├─ components/charts/, lib/, pages/Lab.tsx, pages/Results.tsx   Monte Carlo, sweeps, results, CSV/PNG export
└─ store.ts, router.ts   zustand state; hash routing with the scenario seed in the URL
```

**Simulate first, then play back.** Each controller runs the whole 60 s scenario in a worker and returns a recording: an event log plus traces sampled every 0.05 s. The 3D view, dashboards and side-by-side panes all read from that recording at one shared clock. That makes pause, step, speed control and synchronized comparison exact. Batch runs call the same function with recording off.

## Run locally

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests for the simulation core
npm run build      # static build in dist/
```

The build is fully static (`base: './'`, hash routing), so `dist/` works on any static host. Every push to `main` runs the tests, builds and deploys to GitHub Pages through `.github/workflows/deploy.yml`; pull requests get the tests and build only. If you host it elsewhere, change `og:image` and `og:url` in `index.html` to the new address, since link-preview crawlers ignore relative image paths.

Scenario links are shareable: `#/sim?preset=failure&seed=42`, add `&real=1` for Realistic mode. The site opens in light mode; the toggle in the top bar switches to dark.

## Keyboard (simulator)

`Space` play/pause · `←/→` step · `Shift+←/→` previous/next event · `1–5` presets · `+/−` speed · `R` restart · `G` guided demo · `?` help

## Stack

Vite, React, TypeScript, three.js via react-three-fiber/drei/postprocessing, Zustand, Recharts, Tailwind, Motion, Lucide icons, Vitest. Fonts (Inter Tight, IBM Plex Mono) are bundled, so the site makes no third-party requests.
