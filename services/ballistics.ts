// Minimum-energy ballistic-trajectory engine.
//
// A ballistic missile in free flight follows a Keplerian ellipse with Earth's
// centre at one focus (here: non-rotating spherical Earth, no atmospheric drag).
// For a given ground range there is a unique minimum-energy ellipse; we solve it
// in closed form and propagate position with Kepler's equation.
//
// Sanity-checked against published figures for a ~10,000 km flight:
//   apogee ~1,300 km, flight time ~32 min, burnout speed ~7.2 km/s.

import {
  BallisticSolution,
  LatLng,
  MissileClass,
  TrajectorySample,
} from '../types';
import { EARTH_RADIUS_KM, centralAngle, interpolate } from './geo';

const MU = 398600.4418; // Earth's gravitational parameter, km^3/s^2
const RE = EARTH_RADIUS_KM;

function classify(rangeKm: number): MissileClass {
  if (rangeKm < 1000) return 'SRBM';
  if (rangeKm < 3000) return 'MRBM';
  if (rangeKm < 5500) return 'IRBM';
  return 'ICBM';
}

/** Geometry of the minimum-energy ellipse for a ground sweep angle `lambda`. */
function geometry(lambda: number) {
  const half = Math.max(lambda / 2, 1e-6);
  // Semi-major axis and eccentricity of the minimum-energy ellipse whose two
  // surface intercepts are separated by the central angle `lambda`.
  const a = (RE * (1 + Math.sin(half))) / 2;
  const e = Math.cos(half) / (1 + Math.sin(half));
  return { a, e, half };
}

/** Solve Kepler's equation M = E - e·sin E for the eccentric anomaly E. */
function solveKepler(M: number, e: number): number {
  let E = e < 0.8 ? M : Math.PI; // robust initial guess for high eccentricity
  for (let i = 0; i < 12; i++) {
    const dE = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    E -= dE;
    if (Math.abs(dE) < 1e-10) break;
  }
  return E;
}

/** Closed-form minimum-energy solution between two surface points. */
export function solveBallistic(origin: LatLng, target: LatLng): BallisticSolution {
  const lambda = centralAngle(origin, target);
  const { a, e } = geometry(lambda);

  const apogeeKm = a * (1 + e) - RE;
  const burnoutVelKmS = Math.sqrt(MU * (2 / RE - 1 / a));

  // Mean anomaly at the launch intercept (r = RE), then time over the apogee.
  const cosE1 = Math.min(1, Math.max(-1, (1 - RE / a) / e));
  const E1 = Math.acos(cosE1);
  const M1 = E1 - e * Math.sin(E1);
  const n = Math.sqrt(MU / (a * a * a)); // mean motion, rad/s
  const flightTimeS = (2 * (Math.PI - M1)) / n;

  return {
    rangeKm: lambda * RE,
    apogeeKm,
    flightTimeS,
    burnoutVelKmS,
    // Energy is conserved and both intercepts sit at r = RE, so the idealised
    // (drag-free) re-entry speed equals the burnout speed.
    reentryVelKmS: burnoutVelKmS,
    class: classify(lambda * RE),
  };
}

/**
 * Position and speed `elapsedS` seconds after launch. The sub-vehicle point is
 * placed along the launch→target great circle by the central angle actually
 * swept (true anomaly), so ground speed correctly slows near apogee.
 */
export function propagate(
  origin: LatLng,
  target: LatLng,
  sol: BallisticSolution,
  elapsedS: number
): TrajectorySample {
  const lambda = sol.rangeKm / RE;
  const { a, e } = geometry(lambda);
  const n = Math.sqrt(MU / (a * a * a));

  const cosE1 = Math.min(1, Math.max(-1, (1 - RE / a) / e));
  const E1 = Math.acos(cosE1);
  const M1 = E1 - e * Math.sin(E1);
  const nu1 = Math.PI - lambda / 2; // true anomaly at launch (symmetric arc)

  const t = Math.min(Math.max(elapsedS, 0), sol.flightTimeS);
  const E = solveKepler(M1 + n * t, e);

  const r = a * (1 - e * Math.cos(E));
  let nu = Math.atan2(Math.sqrt(1 - e * e) * Math.sin(E), Math.cos(E) - e);
  if (nu < 0) nu += 2 * Math.PI; // unwrap onto the descending leg

  const groundFraction = Math.min(1, Math.max(0, (nu - nu1) / lambda));
  const ground = interpolate(origin, target, groundFraction);

  return {
    fraction: sol.flightTimeS > 0 ? t / sol.flightTimeS : 1,
    position: { ...ground, altKm: Math.max(0, r - RE) },
    velKmS: Math.sqrt(MU * (2 / r - 1 / a)),
  };
}

/** Discrete samples across the whole flight (for altitude read-outs / charts). */
export function sampleTrajectory(
  origin: LatLng,
  target: LatLng,
  sol: BallisticSolution,
  steps = 64
): TrajectorySample[] {
  const out: TrajectorySample[] = [];
  for (let i = 0; i <= steps; i++) {
    out.push(propagate(origin, target, sol, (i / steps) * sol.flightTimeS));
  }
  return out;
}
