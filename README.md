# SIGNAL — Live Launch & Trajectory Tracker

An interactive digital-map tracker that combines **real public launch data** with a
**physics-based ballistic-trajectory simulation**. Built with React 19 + Vite +
Leaflet.

> ### What is and isn't "live"
> - **LIVE layer (real):** upcoming orbital launches pulled from the public
>   [Launch Library 2](https://thespacedevs.com/llapi) API (The Space Devs) —
>   real launch pads, vehicles and countdown times. No API key required.
> - **BALLISTIC layer (simulated):** trajectories you build yourself. The engine
>   solves the **minimum-energy Keplerian** trajectory between a launch site and a
>   target and animates the vehicle along the true great-circle ground track.
>
> Real-time positions of live military missiles are **not** publicly available, so
> this app does **not** claim to provide them. It's an educational /
> situational-awareness visualiser. The physics is real; the ballistic tracks are
> simulations.

## Features

- Dark interactive world map (Leaflet + CARTO tiles).
- Live launch feed with pulsing pad markers, countdowns and mission details.
- Click-to-build ballistic trajectories from 10 well-known launch sites.
- Accurate per-flight readouts: ground range, apogee, flight time, burnout &
  re-entry velocity, live altitude and downrange %.
- Real-time animation with a 1×–600× simulation clock and play/pause.
- Telemetry sidebar with a sortable contact list.

## Run locally

**Prerequisites:** Node.js 18+

```bash
npm install
npm run dev      # http://localhost:3000
```

Other scripts: `npm run build`, `npm run preview`, `npm run typecheck`.

The app also runs without a bundler (e.g. AI Studio) via the import map in
`index.html`.

## How the physics works

A free-flight ballistic missile follows a Keplerian ellipse with Earth's centre at
one focus. For a given ground range there is a unique minimum-energy ellipse; the
engine (`services/ballistics.ts`) solves it in closed form and propagates position
with Kepler's equation. Validated against published figures for a ~10,000 km
flight: ~1,300 km apogee, ~32 min flight time, ~7.2 km/s burnout speed.
Atmospheric drag and Earth's rotation are neglected (idealised model).

## Project layout

| Path | Purpose |
| --- | --- |
| `App.tsx` | Map, animation loop and telemetry UI |
| `services/geo.ts` | Spherical-Earth geodesy (haversine, great-circle interpolation) |
| `services/ballistics.ts` | Minimum-energy trajectory solver + Kepler propagation |
| `services/feed.ts` | Live launch feed + ballistic track factory |
| `constants.tsx` | Launch sites, tile layer, colours, speed steps |
| `types.ts` | Shared domain types |
