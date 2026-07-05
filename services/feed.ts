// Live data feed + track factories.
//
// The "live" layer is real: upcoming orbital launches from The Space Devs'
// public Launch Library 2 API (no key required). The "ballistic" layer is a
// physics simulation built with `solveBallistic`. We never present simulated
// trajectories as live military data.

import { LIVE_FEED_URL, LAUNCH_SITES } from '../constants';
import { LaunchSite, Track } from '../types';
import { solveBallistic } from './ballistics';

interface LL2Launch {
  id: string;
  name?: string;
  net?: string; // ISO "no earlier than" time
  launch_service_provider?: { name?: string };
  rocket?: { configuration?: { name?: string } };
  pad?: {
    latitude?: string | number;
    longitude?: string | number;
    name?: string;
    location?: { name?: string };
  };
  url?: string;
}

function liveLaunchToTrack(l: LL2Launch): Track | null {
  const lat = Number(l.pad?.latitude);
  const lng = Number(l.pad?.longitude);
  if (!isFinite(lat) || !isFinite(lng) || (lat === 0 && lng === 0)) return null;
  const launchTime = l.net ? Date.parse(l.net) : NaN;
  return {
    id: `live-${l.id}`,
    kind: 'LAUNCH',
    label: l.name ?? 'Scheduled launch',
    origin: { lat, lng },
    originName: l.pad?.location?.name ?? l.pad?.name ?? 'Unknown pad',
    launchTime: isFinite(launchTime) ? launchTime : Date.now(),
    provider: l.launch_service_provider?.name,
    vehicle: l.rocket?.configuration?.name,
    infoUrl: l.url,
  };
}

/**
 * Fetch upcoming real-world launches. Aborts after `timeoutMs` and throws on any
 * failure so the caller can fall back to simulation and report FEED: OFFLINE.
 */
export async function fetchLiveLaunches(timeoutMs = 8000): Promise<Track[]> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(LIVE_FEED_URL, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`feed responded ${res.status}`);
    const data = await res.json();
    const results: LL2Launch[] = Array.isArray(data?.results) ? data.results : [];
    return results
      .map(liveLaunchToTrack)
      .filter((t): t is Track => t !== null);
  } finally {
    clearTimeout(timer);
  }
}

let simCounter = 0;

/** Build a simulated ballistic track and its physics solution. */
export function createBallisticTrack(
  origin: { lat: number; lng: number; name: string },
  target: { lat: number; lng: number; name: string },
  launchTime: number = Date.now()
): Track {
  const solution = solveBallistic(origin, target);
  return {
    id: `sim-${Date.now().toString(36)}-${simCounter++}`,
    kind: 'BALLISTIC',
    label: solution.class,
    origin: { lat: origin.lat, lng: origin.lng },
    originName: origin.name,
    target: { lat: target.lat, lng: target.lng },
    targetName: target.name,
    launchTime,
    solution,
  };
}

const site = (name: string): LaunchSite =>
  LAUNCH_SITES.find((s) => s.name === name)!;

/**
 * A couple of staggered demo trajectories along publicly documented test
 * corridors, so the map is populated even when the live feed is unreachable.
 */
export function demoScenario(now: number = Date.now()): Track[] {
  const vandenberg = site('Vandenberg');
  const plesetsk = site('Plesetsk');
  return [
    createBallisticTrack(
      { ...vandenberg, name: vandenberg.name },
      { lat: 9.39, lng: 167.47, name: 'Kwajalein Atoll (test range)' },
      now + 2000
    ),
    createBallisticTrack(
      { ...plesetsk, name: plesetsk.name },
      { lat: 56.0, lng: 160.0, name: 'Kura Range (Kamchatka)' },
      now + 9000
    ),
  ];
}
