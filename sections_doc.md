# SIGNAL — Design & Architecture Notes

## 1. Purpose
A live launch & ballistic-trajectory tracker on an interactive digital map. It
fuses a **real public data feed** with an **accurate physics simulation**, kept in
clearly separated and clearly labelled layers.

## 2. Data provenance (non-negotiable)
- **LIVE layer:** upcoming orbital launches from Launch Library 2 (The Space Devs),
  a free, public, key-less API. Real pads, vehicles and times.
- **BALLISTIC layer:** user-built trajectories solved by the physics engine. These
  are simulations and are always labelled as such in the UI banner and on each
  contact. The app deliberately does **not** purport to track live weapons in
  real time — that data is not publicly available.

## 3. Physics model (`services/ballistics.ts`)
- Free flight modelled as a Keplerian ellipse, Earth's centre at one focus,
  non-rotating spherical Earth (R = 6371 km, μ = 398600.4418 km³/s²).
- Minimum-energy solution for ground sweep angle Λ:
  - semi-major axis `a = R(1 + sin(Λ/2)) / 2`
  - eccentricity `e = cos(Λ/2) / (1 + sin(Λ/2))`
  - apogee altitude `a(1+e) − R`
  - burnout speed from vis-viva at r = R
  - flight time via mean/eccentric anomaly (`2(π − M₁)/n`)
- Propagation solves Kepler's equation (Newton) for the eccentric anomaly, then
  maps true-anomaly sweep onto the great-circle ground track.
- **Validation:** Λ = π/2 (~10,000 km) → apogee ≈ 1,320 km, flight ≈ 32 min,
  burnout ≈ 7.2 km/s, matching published ICBM figures.
- Idealisations: no atmospheric drag, no Earth rotation/Coriolis, point mass.

## 4. Geodesy (`services/geo.ts`)
Haversine distance, central angle, initial bearing, spherical-linear great-circle
interpolation, and a longitude-unwrapped path sampler (clean antimeridian arcs).

## 5. Map & rendering (`App.tsx`)
- Leaflet map, dark CARTO basemap, custom `divIcon` markers.
- Layers are managed imperatively (one bundle per track) and updated every frame
  from a single `requestAnimationFrame` loop driven off refs; React state is
  refreshed at ~10 Hz only for the telemetry panels (keeps the map smooth).
- Per track: faint dashed predicted arc, solid coloured travelled arc, launch
  marker, target crosshair, apogee diamond, and a glowing moving vehicle.

## 6. UI
- **Top bar:** sim clock (UTC), live/in-flight counts, feed status (click to
  refresh), play/pause, 1×–600× speed.
- **Builder (top-left):** pick a launch site, click the map to set the impact
  point → a minimum-energy arc is computed and animated.
- **Telemetry (right):** sortable contact list + detail card (range, apogee,
  flight time, live altitude/velocity, downrange %).
- **Banner:** explains the live-vs-simulated split up front.

## 7. Phases / colours
PRELAUNCH (grey) → BOOST (amber) → MIDCOURSE (green) → TERMINAL (red) → IMPACT.
Live launches render cyan (ORBITAL).

## 8. Possible extensions
Altitude side-profile chart, ground-station footprints, TLE/satellite overlay,
shareable scenario permalinks, multi-stage burn modelling, drag-corrected re-entry.
