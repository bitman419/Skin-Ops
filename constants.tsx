import { LaunchSite, TrackStatus } from './types';

// Dark basemap that suits the tactical theme. Free CARTO tiles, no API key.
export const MAP_TILE_URL =
  'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png';
export const MAP_ATTRIBUTION =
  '&copy; OpenStreetMap contributors &copy; CARTO';

// Public Launch Library 2 feed (The Space Devs) — real orbital launches, no key.
export const LIVE_FEED_URL =
  'https://ll.thespacedevs.com/2.2.0/launch/upcoming/?limit=15&mode=detailed&hide_recent_previous=true';

// Well-known launch / test sites (public knowledge) for the scenario builder.
export const LAUNCH_SITES: LaunchSite[] = [
  { name: 'Cape Canaveral', country: 'USA', lat: 28.49, lng: -80.57 },
  { name: 'Vandenberg', country: 'USA', lat: 34.74, lng: -120.57 },
  { name: 'Baikonur', country: 'KAZ', lat: 45.92, lng: 63.34 },
  { name: 'Plesetsk', country: 'RUS', lat: 62.93, lng: 40.57 },
  { name: 'Jiuquan', country: 'CHN', lat: 40.96, lng: 100.29 },
  { name: 'Sohae', country: 'PRK', lat: 39.66, lng: 124.71 },
  { name: 'Sriharikota', country: 'IND', lat: 13.72, lng: 80.23 },
  { name: 'Tanegashima', country: 'JPN', lat: 30.4, lng: 130.97 },
  { name: 'Guiana Space Centre', country: 'FRA', lat: 5.24, lng: -52.77 },
  { name: 'Palmachim', country: 'ISR', lat: 31.88, lng: 34.68 },
];

// Status -> colour, used for markers, paths and the legend.
export const STATUS_COLORS: Record<TrackStatus, string> = {
  PRELAUNCH: '#a1a1aa',
  BOOST: '#f59e0b',
  MIDCOURSE: '#22c55e',
  TERMINAL: '#ef4444',
  IMPACT: '#ef4444',
  ORBITAL: '#38bdf8',
};

// Simulation clock speed multipliers offered in the toolbar.
export const SPEED_STEPS = [1, 10, 30, 120, 600];
