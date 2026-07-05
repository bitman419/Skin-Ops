// Spherical-Earth geodesy helpers shared by the trajectory engine and the map.

import { LatLng } from '../types';

export const EARTH_RADIUS_KM = 6371;

const toRad = (d: number) => (d * Math.PI) / 180;
const toDeg = (r: number) => (r * 180) / Math.PI;

/** Great-circle (haversine) distance in km. */
export function distanceKm(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Central angle (radians) subtended at Earth's centre between two points. */
export function centralAngle(a: LatLng, b: LatLng): number {
  return distanceKm(a, b) / EARTH_RADIUS_KM;
}

/** Initial bearing from a to b, degrees in [0, 360). */
export function bearing(a: LatLng, b: LatLng): number {
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const dLng = toRad(b.lng - a.lng);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/**
 * Point at `fraction` (0..1) along the great circle from a to b, via spherical
 * linear interpolation — keeps the path on a true geodesic rather than a
 * straight line in the (distorted) map projection.
 */
export function interpolate(a: LatLng, b: LatLng, fraction: number): LatLng {
  const d = centralAngle(a, b);
  if (d < 1e-9) return { ...a };
  const sinD = Math.sin(d);
  const A = Math.sin((1 - fraction) * d) / sinD;
  const B = Math.sin(fraction * d) / sinD;
  const lat1 = toRad(a.lat);
  const lng1 = toRad(a.lng);
  const lat2 = toRad(b.lat);
  const lng2 = toRad(b.lng);
  const x =
    A * Math.cos(lat1) * Math.cos(lng1) + B * Math.cos(lat2) * Math.cos(lng2);
  const y =
    A * Math.cos(lat1) * Math.sin(lng1) + B * Math.cos(lat2) * Math.sin(lng2);
  const z = A * Math.sin(lat1) + B * Math.sin(lat2);
  return {
    lat: toDeg(Math.atan2(z, Math.sqrt(x * x + y * y))),
    lng: toDeg(Math.atan2(y, x)),
  };
}

/**
 * Sample a great-circle path into `steps`+1 points for drawing. Longitudes are
 * unwrapped so a path crossing the antimeridian doesn't smear across the map.
 */
export function greatCirclePath(a: LatLng, b: LatLng, steps = 96): LatLng[] {
  const pts: LatLng[] = [];
  let prevLng: number | null = null;
  for (let i = 0; i <= steps; i++) {
    const p = interpolate(a, b, i / steps);
    if (prevLng !== null) {
      while (p.lng - prevLng > 180) p.lng -= 360;
      while (p.lng - prevLng < -180) p.lng += 360;
    }
    prevLng = p.lng;
    pts.push(p);
  }
  return pts;
}
