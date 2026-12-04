/**
 * The stores' view of the plugin for dedicated Speak / TTS mode.
 */
import { engine } from "../audio/AudioEngine.ts";
import { ARTIC_PARAMS, SOURCE_PARAMS, clipboardShortcuts, dbToVolume, gestureOpen, setRevision } from "../audio/pluginBridge.ts";
import type { BodyMix, HumanArtic, VoiceSource } from "../wasm/engine.ts";
import { TELE_LABELS, decodeTelemetry } from "../worklet/telemetry.ts";
import { followSpoken, useSpeech } from "./speech.ts";
import { useStore } from "./store.ts";

const POLL_HEADER = 25;
const PARAMS_EVERY = 3;
const LOAD_WINDOW = 500;
const REQUEST_TIMEOUT = 2000;
const LOST_AFTER = 3000;
const LOST = "No answer from the plugin. Open its window again.";

type Params = Record<string, number>;

interface Snapshot {
  revision: number;
  settings: { body: BodyMix; artic: Partial<HumanArtic>; tipFree: boolean; voiced: boolean; f0: number; speech: { text: string; ipa: boolean; rate: number } };
  params: Params;
  speech: SpeechLines;
  speechCursor: number;
  sampleRate: number;
}

interface SpeechLines {
  generation: number;
  lines: string[];
}

const TOKEN = new URLSearchParams(location.search).get("k");
const HEADERS: HeadersInit = TOKEN ? { "X-Chimera-Token": TOKEN } : {};

async function request(path: string, timeout: number | null = REQUEST_TIMEOUT): Promise<Response> {
  const abort = new AbortController();
  const timer = timeout === null ? undefined : setTimeout(() => abort.abort(), timeout);
  try {
    return await fetch(path, { cache: "no-store", headers: HEADERS, signal: abort.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function getJson<T>(path: string, timeout: number | null = REQUEST_TIMEOUT): Promise<T> {
  const r = await request(path, timeout);
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  return (await r.json()) as T;
}

let revision = -1;
let linesGeneration = -1;

function adopt(s: Snapshot): void {
  revision = s.revision;
  setRevision(s.revision);
  if (s.sampleRate > 0) engine.sampleRate = s.sampleRate;
  const initial = useStore.getInitialState();
  const source = { ...initial.source, f0: s.settings.f0, voiced: s.settings.voiced } as VoiceSource;
  for (const [key, id] of Object.entries(SOURCE_PARAMS)) (source as unknown as Params)[key] = s.params[id];
  const artic = { ...initial.artic, ...s.settings.artic } as HumanArtic;
  for (const [key, id] of Object.entries(ARTIC_PARAMS)) (artic as unknown as Params)[key] = s.params[id];
  useStore.setState({ started: true, body: s.settings.body, source, artic, tipFree: s.settings.tipFree, volume: dbToVolume(s.params.gain) });
  linesGeneration = s.speech.generation;
  const { text, ipa, rate } = s.settings.speech;
  useSpeech.setState({ text, ipa, rate, lines: s.speech.lines, cursor: s.speechCursor });
}

function followParams(p: Params): void {
  const st = useStore.getState();
  let source: Partial<VoiceSource> | null = null;
  for (const [key, id] of Object.entries(SOURCE_PARAMS)) {
    if (!gestureOpen(id) && p[id] !== (st.source as unknown as Params)[key]) (source ??= {} as Partial<VoiceSource>)[key as "fry"] = p[id];
  }
  let artic: Partial<HumanArtic> | null = null;
  for (const [key, id] of Object.entries(ARTIC_PARAMS)) {
    if (!gestureOpen(id) && p[id] !== (st.artic as unknown as Params)[key]) (artic ??= {} as Partial<HumanArtic>)[key as "epilarynx"] = p[id];
  }
  const volume = dbToVolume(p.gain);
  const patch: Partial<ReturnType<typeof useStore.getState>> = {};
  if (source) patch.source = { ...st.source, ...source };
  if (artic) patch.artic = { ...st.artic, ...artic };
  if (!gestureOpen("gain") && volume !== st.volume) patch.volume = volume;
  if (Object.keys(patch).length) useStore.setState(patch);
}

let analysers: ReturnType<typeof engine.pluginAnalysers> | null = null;
let busy = 0, audio = 0, loadAt = 0;
let frames = 0;

async function poll(): Promise<void> {
  const r = await request("/poll");
  const buf = await r.arrayBuffer();
  const h = new Float64Array(buf, 0, POLL_HEADER);
  const [rev, , , , , , busyNs, audioNs, , faulted, , female, child, spokenSerial, spokenLine, spokenGeneration, spokenT0, lines, speechCursor, beatStep, , , , samples, n] = h;
  if (n > 0) {
    const { t, nPh, nOr } = decodeTelemetry(new Float64Array(buf, 8 * POLL_HEADER, n), new Uint8Array(buf, 8 * (POLL_HEADER + n), TELE_LABELS));
    engine.receive({ type: "telemetry", t, load: engine.load, body: { female, child }, nPh, nOr, beatStep });
  }
  if (samples > 0) {
    const at = 8 * (POLL_HEADER + n) + (n > 0 ? TELE_LABELS : 0);
    analysers?.feed(new Float32Array(buf.slice(at, at + 4 * samples)));
  }
  busy += busyNs;
  audio += audioNs;
  const now = performance.now();
  if (now - loadAt > LOAD_WINDOW && audio > 0) {
    engine.load = busy / audio;
    busy = audio = 0;
    loadAt = now;
  }
  engine.error = faulted ? "The voice engine stopped. Reload the plugin to start it again." : null;

  if (rev !== revision) {
    adopt(await getJson<Snapshot>("/state"));
    return;
  }
  if (lines !== linesGeneration) {
    linesGeneration = lines;
    useSpeech.setState({ lines: (await getJson<SpeechLines>("/speech")).lines });
  }
  if (speechCursor !== useSpeech.getState().cursor) useSpeech.setState({ cursor: speechCursor });
  void followSpoken(spokenSerial, spokenLine, spokenGeneration, spokenT0);
  if (++frames % PARAMS_EVERY === 0) followParams(await getJson<Params>("/params"));
}

let answered = performance.now();

function loop(): void {
  poll()
    .then(
      () => {
        answered = performance.now();
      },
      (e) => console.error("plugin poll:", e),
    )
    .finally(() => {
      if (performance.now() - answered < LOST_AFTER) {
        requestAnimationFrame(loop);
      } else {
        engine.error = LOST;
        setTimeout(loop, 1000);
      }
    });
}

export async function attachToPlugin(): Promise<void> {
  document.documentElement.classList.add("plugin-page");
  clipboardShortcuts();
  adopt(await getJson<Snapshot>("/state", null));
  analysers = engine.pluginAnalysers();
  requestAnimationFrame(loop);
}
