import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Radio,
  Rocket,
  Play,
  Pause,
  Crosshair,
  Trash2,
  RefreshCw,
  Gauge,
  Satellite,
  AlertTriangle,
  X,
  Target,
  Activity,
} from 'lucide-react';
import { FeedStatus, Track, TrackStatus, TrajectorySample } from './types';
import {
  LAUNCH_SITES,
  MAP_ATTRIBUTION,
  MAP_TILE_URL,
  SPEED_STEPS,
  STATUS_COLORS,
} from './constants';
import { propagate } from './services/ballistics';
import { greatCirclePath, interpolate } from './services/geo';
import { createBallisticTrack, demoScenario, fetchLiveLaunches } from './services/feed';

// --- Pure helpers ----------------------------------------------------------

interface Evaluation {
  status: TrackStatus;
  sample?: TrajectorySample;
  fraction: number;
  countdownMs?: number; // +ve = time until launch
  elapsedS?: number;
}

/** Current status / position of a track at simulation time `now` (epoch ms). */
function evaluate(track: Track, now: number): Evaluation {
  if (track.kind === 'LAUNCH') {
    const countdownMs = track.launchTime - now;
    return { status: countdownMs > 0 ? 'PRELAUNCH' : 'ORBITAL', fraction: 0, countdownMs };
  }
  const sol = track.solution!;
  const target = track.target!;
  const elapsedS = (now - track.launchTime) / 1000;
  if (elapsedS <= 0) {
    return {
      status: 'PRELAUNCH',
      sample: propagate(track.origin, target, sol, 0),
      fraction: 0,
      countdownMs: -elapsedS * 1000,
      elapsedS,
    };
  }
  if (elapsedS >= sol.flightTimeS) {
    return {
      status: 'IMPACT',
      sample: propagate(track.origin, target, sol, sol.flightTimeS),
      fraction: 1,
      elapsedS,
    };
  }
  const sample = propagate(track.origin, target, sol, elapsedS);
  const f = sample.fraction;
  const status: TrackStatus = f < 0.12 ? 'BOOST' : f < 0.85 ? 'MIDCOURSE' : 'TERMINAL';
  return { status, sample, fraction: f, elapsedS };
}

const icon = (cls: string, size: number, html = '') =>
  L.divIcon({
    className: `mt-icon ${cls}`,
    html,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });

function fmtClock(ms: number): string {
  return new Date(ms).toISOString().replace('T', ' ').slice(0, 19) + 'Z';
}

function fmtTimer(ms: number): string {
  const past = ms <= 0;
  const s = Math.floor(Math.abs(ms) / 1000);
  const hh = String(Math.floor(s / 3600)).padStart(2, '0');
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `T${past ? '+' : '-'}${hh}:${mm}:${ss}`;
}

const km = (v: number) => `${Math.round(v).toLocaleString()} km`;

// --- Leaflet layer bundles -------------------------------------------------

type Bundle =
  | {
      kind: 'BALLISTIC';
      path: L.LatLngLiteral[];
      predicted: L.Polyline;
      traveled: L.Polyline;
      origin: L.Marker;
      target: L.Marker;
      apogee: L.Marker;
      vehicle: L.Marker;
    }
  | { kind: 'LAUNCH'; origin: L.Marker };

// --- Component -------------------------------------------------------------

export default function App() {
  const mapElRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layersRef = useRef<Map<string, Bundle>>(new Map());
  const drawRef = useRef<() => void>(() => {});

  const [tracks, setTracks] = useState<Track[]>([]);
  const [feedStatus, setFeedStatus] = useState<FeedStatus>('CONNECTING');
  const [now, setNow] = useState<number>(Date.now());
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(30);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [armedOrigin, setArmedOrigin] = useState<string>('');
  const [showBanner, setShowBanner] = useState(true);

  // Refs mirroring state, read by the animation loop and Leaflet callbacks.
  const nowRef = useRef(now);
  const playingRef = useRef(playing);
  const speedRef = useRef(speed);
  const tracksRef = useRef(tracks);
  const selectedRef = useRef(selectedId);
  const armedRef = useRef(armedOrigin);
  nowRef.current = now;
  playingRef.current = playing;
  speedRef.current = speed;
  tracksRef.current = tracks;
  selectedRef.current = selectedId;
  armedRef.current = armedOrigin;

  // --- Per-frame draw: update Leaflet layers without re-rendering React. ---
  drawRef.current = () => {
    const layers = layersRef.current;
    const t = nowRef.current;
    for (const track of tracksRef.current) {
      const bundle = layers.get(track.id);
      if (!bundle) continue;
      const ev = evaluate(track, t);
      const selected = track.id === selectedRef.current;

      if (bundle.kind === 'LAUNCH') {
        const el = bundle.origin.getElement();
        if (el) el.style.opacity = selected ? '1' : '0.95';
        continue;
      }

      const color = STATUS_COLORS[ev.status];
      bundle.predicted.setStyle({
        color: selected ? '#71717a' : '#3f3f46',
        opacity: selected ? 0.9 : 0.5,
      });

      const vEl = bundle.vehicle.getElement();
      if (ev.status === 'PRELAUNCH') {
        bundle.vehicle.setLatLng(track.origin);
        if (vEl) vEl.style.opacity = '0';
        bundle.traveled.setLatLngs([]);
      } else if (ev.sample) {
        const { lat, lng } = ev.sample.position;
        bundle.vehicle.setLatLng([lat, lng]);
        if (vEl) {
          vEl.style.opacity = '1';
          vEl.style.color = color;
        }
        const steps = bundle.path.length - 1;
        const k = Math.max(1, Math.round(ev.fraction * steps));
        bundle.traveled.setLatLngs(bundle.path.slice(0, k + 1));
        bundle.traveled.setStyle({ color, weight: selected ? 3 : 2 });
      }
    }
  };

  // --- Create the map once. ---
  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return;
    const map = L.map(mapElRef.current, {
      center: [25, 10],
      zoom: 2,
      minZoom: 2,
      worldCopyJump: true,
      zoomControl: true,
      attributionControl: true,
    });
    L.tileLayer(MAP_TILE_URL, {
      attribution: MAP_ATTRIBUTION,
      subdomains: 'abcd',
      maxZoom: 18,
    }).addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      const originName = armedRef.current;
      if (!originName) return;
      const s = LAUNCH_SITES.find((x) => x.name === originName);
      if (!s) return;
      const target = {
        lat: e.latlng.lat,
        lng: e.latlng.lng,
        name: `Impact ${e.latlng.lat.toFixed(2)}, ${e.latlng.lng.toFixed(2)}`,
      };
      const track = createBallisticTrack({ ...s }, target, nowRef.current + 1500);
      setTracks((prev) => [...prev, track]);
      setSelectedId(track.id);
      setArmedOrigin('');
    });

    mapRef.current = map;
    setTimeout(() => map.invalidateSize(), 0);
    return () => {
      map.remove();
      mapRef.current = null;
      layersRef.current.clear();
    };
  }, []);

  // --- Sync Leaflet layers with the track list. ---
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const layers = layersRef.current;
    const seen = new Set<string>();

    const select = (id: string) => () => setSelectedId(id);

    for (const track of tracks) {
      seen.add(track.id);
      if (layers.has(track.id)) continue;

      if (track.kind === 'LAUNCH') {
        const origin = L.marker(track.origin, {
          icon: icon('mt-live', 14, '<span class="ring"></span><span class="core"></span>'),
        })
          .addTo(map)
          .bindTooltip(
            `${track.label}<br>${track.originName}${track.vehicle ? `<br>${track.vehicle}` : ''}`,
            { direction: 'top', offset: [0, -8] }
          )
          .on('click', select(track.id));
        layers.set(track.id, { kind: 'LAUNCH', origin });
        continue;
      }

      const target = track.target!;
      const path = greatCirclePath(track.origin, target, 128);
      const predicted = L.polyline(path, {
        color: '#3f3f46',
        weight: 1,
        opacity: 0.5,
        dashArray: '4 6',
      }).addTo(map);
      const traveled = L.polyline([], { color: '#22c55e', weight: 2 }).addTo(map);
      const origin = L.marker(track.origin, { icon: icon('mt-origin', 10) })
        .addTo(map)
        .bindTooltip(`${track.label} · launch<br>${track.originName}`, {
          direction: 'top',
          offset: [0, -6],
        })
        .on('click', select(track.id));
      const targetMarker = L.marker(target, { icon: icon('mt-target', 16) })
        .addTo(map)
        .bindTooltip(track.targetName ?? 'Impact point', { direction: 'top' })
        .on('click', select(track.id));
      const apogee = L.marker(interpolate(track.origin, target, 0.5), {
        icon: icon('mt-apogee', 9),
      })
        .addTo(map)
        .bindTooltip(`Apogee ≈ ${km(track.solution!.apogeeKm)}`, { direction: 'top' });
      const vehicle = L.marker(track.origin, {
        icon: icon('mt-vehicle', 12, '<span class="ring"></span><span class="core"></span>'),
        zIndexOffset: 1000,
      })
        .addTo(map)
        .on('click', select(track.id));

      layers.set(track.id, {
        kind: 'BALLISTIC',
        path,
        predicted,
        traveled,
        origin,
        target: targetMarker,
        apogee,
        vehicle,
      });
    }

    for (const [id, bundle] of layers) {
      if (seen.has(id)) continue;
      if (bundle.kind === 'BALLISTIC') {
        [bundle.predicted, bundle.traveled, bundle.origin, bundle.target, bundle.apogee, bundle.vehicle].forEach(
          (l) => l.remove()
        );
      } else {
        bundle.origin.remove();
      }
      layers.delete(id);
    }

    drawRef.current();
  }, [tracks]);

  // --- Animation loop (runs once). ---
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const loop = (t: number) => {
      const dt = t - last;
      last = t;
      if (playingRef.current) nowRef.current += dt * speedRef.current;
      drawRef.current();
      acc += dt;
      if (acc >= 100) {
        acc = 0;
        setNow(nowRef.current);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  // --- Initial data load: demo trajectories + live feed. ---
  useEffect(() => {
    const seed = Date.now();
    nowRef.current = seed;
    setNow(seed);
    setTracks(demoScenario(seed));
    fetchLiveLaunches()
      .then((live) => {
        setTracks((prev) => [...prev, ...live]);
        setFeedStatus('LIVE');
      })
      .catch(() => setFeedStatus('OFFLINE'));
  }, []);

  // --- Pan to a track when selected. ---
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedId) return;
    const track = tracks.find((t) => t.id === selectedId);
    if (!track) return;
    map.setView([track.origin.lat, track.origin.lng], Math.max(map.getZoom(), 4), {
      animate: true,
    });
  }, [selectedId]);

  // --- Toolbar actions ---
  const refreshFeed = () => {
    setFeedStatus('CONNECTING');
    fetchLiveLaunches()
      .then((live) => {
        setTracks((prev) => [...prev.filter((t) => t.kind !== 'LAUNCH'), ...live]);
        setFeedStatus('LIVE');
      })
      .catch(() => setFeedStatus('OFFLINE'));
  };
  const clearSims = () => {
    setTracks((prev) => prev.filter((t) => t.kind !== 'BALLISTIC'));
    setSelectedId(null);
  };
  const loadDemo = () =>
    setTracks((prev) => [
      ...prev.filter((t) => t.kind === 'LAUNCH'),
      ...demoScenario(nowRef.current + 1000),
    ]);

  // --- Derived UI data ---
  const evaluated = tracks
    .map((track) => ({ track, ev: evaluate(track, now) }))
    .sort((a, b) => rank(a) - rank(b));
  const selected = evaluated.find((e) => e.track.id === selectedId) ?? null;
  const inFlight = evaluated.filter(
    (e) => e.track.kind === 'BALLISTIC' && e.ev.status !== 'PRELAUNCH' && e.ev.status !== 'IMPACT'
  ).length;

  return (
    <div className="h-full w-full flex flex-col bg-black text-zinc-100">
      <TopBar
        now={now}
        feedStatus={feedStatus}
        playing={playing}
        speed={speed}
        liveCount={tracks.filter((t) => t.kind === 'LAUNCH').length}
        inFlight={inFlight}
        onTogglePlay={() => setPlaying((p) => !p)}
        onSpeed={setSpeed}
        onRefresh={refreshFeed}
      />

      {showBanner && <Banner onClose={() => setShowBanner(false)} feedStatus={feedStatus} />}

      <div className="relative flex-1 min-h-0">
        <div ref={mapElRef} className="absolute inset-0" />

        {/* Scenario builder (top-left) */}
        <div className="absolute top-3 left-3 z-[500] w-72 max-w-[80vw] pointer-events-auto">
          <div className="bg-zinc-950/85 backdrop-blur-md tactical-border rounded-xl p-3 space-y-3">
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-zinc-400">
              <Crosshair className="w-4 h-4 text-green-500" /> Trajectory Builder
            </div>
            <select
              value={armedOrigin}
              onChange={(e) => setArmedOrigin(e.target.value)}
              className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-2 text-sm font-mono focus:outline-none focus:border-green-500"
            >
              <option value="">Select launch site…</option>
              {LAUNCH_SITES.map((s) => (
                <option key={s.name} value={s.name}>
                  {s.name} ({s.country})
                </option>
              ))}
            </select>
            <p className="text-[11px] text-zinc-500 leading-relaxed">
              {armedOrigin ? (
                <span className="text-green-400">
                  ARMED — click anywhere on the map to set the impact point.
                </span>
              ) : (
                'Pick a site, then click the map to compute a minimum-energy ballistic arc.'
              )}
            </p>
            <div className="flex gap-2">
              <button
                onClick={loadDemo}
                className="flex-1 text-[11px] font-mono uppercase bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded-lg px-2 py-1.5 transition-colors"
              >
                Demo
              </button>
              <button
                onClick={clearSims}
                className="flex-1 text-[11px] font-mono uppercase bg-zinc-900 hover:bg-red-950 border border-zinc-800 hover:border-red-500/40 rounded-lg px-2 py-1.5 flex items-center justify-center gap-1 transition-colors"
              >
                <Trash2 className="w-3 h-3" /> Clear
              </button>
            </div>
          </div>
          <Legend />
        </div>

        {/* Telemetry (right) */}
        <div className="absolute top-3 right-3 bottom-3 z-[500] w-80 max-w-[85vw] pointer-events-auto flex flex-col gap-3">
          {selected && <DetailCard entry={selected} now={now} onClose={() => setSelectedId(null)} />}
          <TrackList
            entries={evaluated}
            selectedId={selectedId}
            onSelect={setSelectedId}
            now={now}
          />
        </div>
      </div>
    </div>
  );
}

// rank: in-flight sims first, then prelaunch sims, then live by soonest, impacts last.
function rank({ track, ev }: { track: Track; ev: Evaluation }): number {
  if (track.kind === 'BALLISTIC') {
    if (ev.status === 'IMPACT') return 5e12;
    if (ev.status === 'PRELAUNCH') return 1e12 + (ev.countdownMs ?? 0);
    return -1e12 + (ev.elapsedS ?? 0); // active flights sorted by elapsed
  }
  return 2e12 + (ev.countdownMs ?? 0);
}

// --- Sub-components --------------------------------------------------------

const FEED_BADGE: Record<FeedStatus, { label: string; cls: string }> = {
  CONNECTING: { label: 'FEED: CONNECTING', cls: 'text-yellow-400 border-yellow-500/40' },
  LIVE: { label: 'FEED: LIVE', cls: 'text-green-400 border-green-500/40' },
  OFFLINE: { label: 'FEED: OFFLINE', cls: 'text-red-400 border-red-500/40' },
};

const TopBar: React.FC<{
  now: number;
  feedStatus: FeedStatus;
  playing: boolean;
  speed: number;
  liveCount: number;
  inFlight: number;
  onTogglePlay: () => void;
  onSpeed: (s: number) => void;
  onRefresh: () => void;
}> = ({ now, feedStatus, playing, speed, liveCount, inFlight, onTogglePlay, onSpeed, onRefresh }) => (
  <header className="flex items-center justify-between gap-4 px-4 py-2.5 border-b border-zinc-800 bg-black/80 backdrop-blur-md z-[600]">
    <div className="flex items-center gap-3">
      <div className="w-8 h-8 bg-green-500 rounded flex items-center justify-center">
        <Satellite className="w-5 h-5 text-black" />
      </div>
      <div>
        <h1 className="text-lg font-bold font-space tracking-tight leading-none">SIGNAL</h1>
        <p className="text-[10px] font-mono text-zinc-500 uppercase tracking-widest">
          Launch &amp; Trajectory Tracker
        </p>
      </div>
    </div>

    <div className="hidden md:flex items-center gap-4 font-mono text-xs">
      <span className="text-zinc-300">{fmtClock(now)}</span>
      <span className="flex items-center gap-1 text-cyan-400">
        <Radio className="w-3.5 h-3.5" /> {liveCount} live
      </span>
      <span className="flex items-center gap-1 text-green-400">
        <Activity className="w-3.5 h-3.5" /> {inFlight} in-flight
      </span>
    </div>

    <div className="flex items-center gap-2">
      <button
        onClick={onRefresh}
        className={`text-[10px] font-mono px-2 py-1 rounded border bg-zinc-950 ${FEED_BADGE[feedStatus].cls} flex items-center gap-1`}
        title="Refresh live feed"
      >
        <RefreshCw className="w-3 h-3" /> {FEED_BADGE[feedStatus].label}
      </button>
      <div className="flex items-center gap-1 bg-zinc-900 border border-zinc-800 rounded-lg px-1 py-1">
        <button onClick={onTogglePlay} className="p-1 hover:text-green-400" title="Play / pause">
          {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
        </button>
        <Gauge className="w-3.5 h-3.5 text-zinc-500" />
        <select
          value={speed}
          onChange={(e) => onSpeed(Number(e.target.value))}
          className="bg-transparent text-xs font-mono focus:outline-none cursor-pointer"
          title="Simulation speed"
        >
          {SPEED_STEPS.map((s) => (
            <option key={s} value={s} className="bg-zinc-900">
              {s}×
            </option>
          ))}
        </select>
      </div>
    </div>
  </header>
);

const Banner: React.FC<{ onClose: () => void; feedStatus: FeedStatus }> = ({ onClose, feedStatus }) => (
  <div className="flex items-start gap-3 px-4 py-2 bg-amber-950/40 border-b border-amber-500/30 text-[11px] leading-relaxed text-amber-200/90 z-[600]">
    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
    <p className="flex-1">
      <span className="font-semibold">How this works:</span> the{' '}
      <span className="text-cyan-300 font-mono">LIVE</span> layer shows real upcoming orbital
      launches from the public Launch Library 2 feed (The Space Devs).{' '}
      {feedStatus === 'OFFLINE' && (
        <span className="text-red-300">Feed unreachable — showing simulation only. </span>
      )}
      The <span className="text-green-300 font-mono">BALLISTIC</span> layer is a physics{' '}
      <span className="font-semibold">simulation</span> (Keplerian minimum-energy model) — it is{' '}
      <span className="font-semibold">not</span> real-time tracking of live weapons, which is not
      publicly available. For education and situational awareness only.
    </p>
    <button onClick={onClose} className="text-amber-400/70 hover:text-amber-200">
      <X className="w-4 h-4" />
    </button>
  </div>
);

const Legend: React.FC = () => (
  <div className="mt-3 bg-zinc-950/85 backdrop-blur-md tactical-border rounded-xl p-3">
    <div className="text-[10px] font-mono uppercase tracking-widest text-zinc-500 mb-2">Phase</div>
    <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] font-mono">
      {(
        [
          ['BOOST', 'Boost'],
          ['MIDCOURSE', 'Midcourse'],
          ['TERMINAL', 'Terminal'],
          ['ORBITAL', 'Live launch'],
        ] as [TrackStatus, string][]
      ).map(([k, label]) => (
        <div key={k} className="flex items-center gap-2 text-zinc-300">
          <span
            className="w-2.5 h-2.5 rounded-full"
            style={{ background: STATUS_COLORS[k], boxShadow: `0 0 6px ${STATUS_COLORS[k]}` }}
          />
          {label}
        </div>
      ))}
    </div>
  </div>
);

const StatusDot: React.FC<{ status: TrackStatus }> = ({ status }) => (
  <span
    className="inline-block w-2.5 h-2.5 rounded-full shrink-0"
    style={{ background: STATUS_COLORS[status], boxShadow: `0 0 6px ${STATUS_COLORS[status]}` }}
  />
);

const TrackList: React.FC<{
  entries: { track: Track; ev: Evaluation }[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  now: number;
}> = ({ entries, selectedId, onSelect, now }) => (
  <div className="flex-1 min-h-0 bg-zinc-950/85 backdrop-blur-md tactical-border rounded-xl flex flex-col overflow-hidden">
    <div className="px-3 py-2 border-b border-zinc-800 flex items-center justify-between">
      <span className="text-xs font-mono uppercase tracking-widest text-zinc-400">Tracks</span>
      <span className="text-[10px] font-mono text-zinc-600">{entries.length} contacts</span>
    </div>
    <div className="overflow-y-auto flex-1">
      {entries.length === 0 && (
        <p className="p-4 text-xs text-zinc-600 italic">No contacts. Build a trajectory or refresh the feed.</p>
      )}
      {entries.map(({ track, ev }) => {
        const active = track.id === selectedId;
        const live = track.kind === 'LAUNCH';
        return (
          <button
            key={track.id}
            onClick={() => onSelect(track.id)}
            className={`w-full text-left px-3 py-2 border-b border-zinc-900 flex items-center gap-3 transition-colors ${
              active ? 'bg-zinc-900' : 'hover:bg-zinc-900/50'
            }`}
          >
            <StatusDot status={ev.status} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-sm truncate">
                {live ? (
                  <Rocket className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                ) : (
                  <Target className="w-3.5 h-3.5 text-green-400 shrink-0" />
                )}
                <span className="truncate font-medium">{track.label}</span>
              </div>
              <div className="text-[10px] font-mono text-zinc-500 truncate">
                {live ? track.originName : `${track.originName} → ${track.targetName ?? '?'}`}
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-[10px] font-mono text-zinc-400">
                {ev.status === 'IMPACT'
                  ? 'IMPACT'
                  : ev.countdownMs !== undefined
                  ? fmtTimer(ev.countdownMs)
                  : `${Math.round(ev.fraction * 100)}%`}
              </div>
              {!live && ev.sample && ev.status !== 'PRELAUNCH' && (
                <div className="text-[10px] font-mono text-zinc-600">
                  {Math.round(ev.sample.position.altKm)}km
                </div>
              )}
            </div>
          </button>
        );
      })}
    </div>
  </div>
);

const Stat: React.FC<{ label: string; value: string; accent?: string }> = ({ label, value, accent }) => (
  <div className="bg-zinc-900/60 rounded-lg p-2">
    <div className="text-[9px] font-mono uppercase tracking-widest text-zinc-500">{label}</div>
    <div className={`text-sm font-mono ${accent ?? 'text-zinc-100'}`}>{value}</div>
  </div>
);

const DetailCard: React.FC<{
  entry: { track: Track; ev: Evaluation };
  now: number;
  onClose: () => void;
}> = ({ entry, onClose }) => {
  const { track, ev } = entry;
  const color = STATUS_COLORS[ev.status];

  if (track.kind === 'LAUNCH') {
    return (
      <div className="bg-zinc-950/90 backdrop-blur-md tactical-border rounded-xl p-3">
        <Head label={track.label} status={ev.status} color={color} onClose={onClose} />
        <div className="grid grid-cols-2 gap-2 mt-3">
          <Stat label="Countdown" value={fmtTimer(ev.countdownMs ?? 0)} accent="text-cyan-300" />
          <Stat label="Vehicle" value={track.vehicle ?? '—'} />
          <Stat label="Provider" value={track.provider ?? '—'} />
          <Stat label="Pad" value={track.originName} />
        </div>
        <div className="mt-2 text-[10px] font-mono text-zinc-500">
          {track.origin.lat.toFixed(2)}, {track.origin.lng.toFixed(2)} · scheduled {fmtClock(track.launchTime)}
        </div>
        {track.infoUrl && (
          <a
            href={track.infoUrl}
            target="_blank"
            rel="noreferrer"
            className="mt-2 inline-block text-[11px] font-mono text-cyan-400 hover:underline"
          >
            mission details →
          </a>
        )}
      </div>
    );
  }

  const sol = track.solution!;
  const alt = ev.sample ? ev.sample.position.altKm : 0;
  const vel = ev.sample ? ev.sample.velKmS : sol.burnoutVelKmS;
  return (
    <div className="bg-zinc-950/90 backdrop-blur-md tactical-border rounded-xl p-3">
      <Head label={`${sol.class} · ${track.label}`} status={ev.status} color={color} onClose={onClose} />
      <div className="text-[10px] font-mono text-zinc-500 mt-1 truncate">
        {track.originName} → {track.targetName}
      </div>
      <div className="grid grid-cols-3 gap-2 mt-3">
        <Stat label="Range" value={km(sol.rangeKm)} />
        <Stat label="Apogee" value={km(sol.apogeeKm)} accent="text-cyan-300" />
        <Stat label="Flight" value={`${Math.floor(sol.flightTimeS / 60)}m ${Math.round(sol.flightTimeS % 60)}s`} />
        <Stat
          label="Altitude"
          value={`${Math.round(alt)} km`}
          accent={ev.status === 'PRELAUNCH' ? 'text-zinc-500' : 'text-green-300'}
        />
        <Stat label="Velocity" value={`${vel.toFixed(2)} km/s`} accent="text-green-300" />
        <Stat
          label={ev.status === 'IMPACT' ? 'Status' : ev.status === 'PRELAUNCH' ? 'Launch in' : 'Downrange'}
          value={
            ev.status === 'IMPACT'
              ? 'IMPACT'
              : ev.status === 'PRELAUNCH'
              ? fmtTimer(ev.countdownMs ?? 0)
              : `${Math.round(ev.fraction * 100)}%`
          }
          accent="text-zinc-200"
        />
      </div>
      <div className="mt-2 h-1.5 bg-zinc-800 rounded-full overflow-hidden">
        <div
          className="h-full rounded-full transition-[width] duration-200"
          style={{ width: `${ev.fraction * 100}%`, background: color }}
        />
      </div>
      <div className="mt-2 text-[10px] font-mono text-zinc-600">
        Burnout {sol.burnoutVelKmS.toFixed(2)} km/s · re-entry ≈ {sol.reentryVelKmS.toFixed(2)} km/s (drag-free model)
      </div>
    </div>
  );
};

const Head: React.FC<{ label: string; status: TrackStatus; color: string; onClose: () => void }> = ({
  label,
  status,
  color,
  onClose,
}) => (
  <div className="flex items-center justify-between gap-2">
    <div className="flex items-center gap-2 min-w-0">
      <StatusDot status={status} />
      <span className="font-semibold truncate">{label}</span>
    </div>
    <div className="flex items-center gap-2 shrink-0">
      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded border" style={{ color, borderColor: color }}>
        {status}
      </span>
      <button onClick={onClose} className="text-zinc-500 hover:text-zinc-200">
        <X className="w-4 h-4" />
      </button>
    </div>
  </div>
);
