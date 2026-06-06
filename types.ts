// Domain types for the live launch / ballistic-trajectory tracker.

export interface LatLng {
  lat: number;
  lng: number;
}

/** A geographic point with an altitude in km above mean sea level. */
export type GeoPoint = LatLng & { altKm: number };

export type TrackKind =
  | 'BALLISTIC' // simulated ballistic trajectory (physics model)
  | 'LAUNCH'; // real orbital launch from the live public feed

export type TrackStatus =
  | 'PRELAUNCH'
  | 'BOOST'
  | 'MIDCOURSE'
  | 'TERMINAL'
  | 'IMPACT'
  | 'ORBITAL';

/** Classification by ballistic ground range (km). Informational only. */
export type MissileClass = 'SRBM' | 'MRBM' | 'IRBM' | 'ICBM';

export interface BallisticSolution {
  rangeKm: number; // great-circle ground range
  apogeeKm: number; // peak altitude above the surface
  flightTimeS: number; // total free-flight time
  burnoutVelKmS: number; // required burnout speed (vis-viva at the surface)
  reentryVelKmS: number; // idealised speed at impact (no atmospheric drag)
  class: MissileClass;
}

/** A single sample along a flight, used for drawing and telemetry. */
export interface TrajectorySample {
  fraction: number; // 0..1 of total flight time
  position: GeoPoint; // sub-vehicle ground point + altitude
  velKmS: number; // instantaneous speed
}

export interface Track {
  id: string;
  kind: TrackKind;
  label: string;
  origin: LatLng;
  originName: string;
  launchTime: number; // epoch ms (may be in the future for pre-launch)

  // Ballistic-only fields.
  target?: LatLng;
  targetName?: string;
  solution?: BallisticSolution;

  // Live-feed metadata (LAUNCH kind).
  provider?: string;
  vehicle?: string;
  infoUrl?: string;
}

/** Live data-feed connection state, surfaced honestly in the UI. */
export type FeedStatus = 'CONNECTING' | 'LIVE' | 'OFFLINE';

/** Preset launch / test sites for the scenario builder. */
export interface LaunchSite {
  name: string;
  country: string;
  lat: number;
  lng: number;
}
