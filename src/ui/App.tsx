import { lazy, Suspense, useEffect, useState } from "react";
import { useStore } from "./store.ts";
import { engine } from "../audio/AudioEngine.ts";
import { inPlugin } from "../audio/pluginBridge.ts";
import { AnatomyView } from "./components/AnatomyView.tsx";
import { Segmented, Toggle } from "./components/Controls.tsx";
import { Screen } from "./components/Screen.tsx";
import { SpeakRight, speechInfo, speechSlots, speechWords } from "./components/SpeakPanel.tsx";
import type { BodyName } from "../worklet/protocol.ts";
import { BodyPad } from "./components/BodyPad.tsx";
import { ResizeGrip } from "./components/ResizeGrip.tsx";
import { presetOf, PRESETS } from "./body.ts";

// three.js only loads when the 3D view is first shown
const AnatomyView3D = lazy(() => import("./components/AnatomyView3D.tsx").then((m) => ({ default: m.AnatomyView3D })));

function TopBar() {
  const started = useStore((s) => s.started);
  const startError = useStore((s) => s.startError);
  const volume = useStore((s) => s.volume);
  const setVolume = useStore((s) => s.setVolume);
  const wet = useStore((s) => s.wet);
  const setWet = useStore((s) => s.setWet);
  const light = useStore((s) => s.lightAudio);
  const [load, setLoad] = useState(0);
  const [stopped, setStopped] = useState<string | null>(null);
  useEffect(() => {
    const id = setInterval(() => {
      setLoad(engine.load);
      if (inPlugin) setStopped(engine.error);
    }, 500);
    return () => clearInterval(id);
  }, []);
  const err = stopped ?? startError;
  return (
    <header className="topbar">
      <div className="brand">
        <span className="wordmark">Chimera</span>
        <span className="tagline">Sinitic IPA</span>
      </div>
      <div className="topbar-right">
        {!inPlugin && (
          <label className="volume" title="Room ambience mix (0 % dry anechoic – 100 % wet room)">
            <span>Wet {Math.round(wet * 100)}%</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={wet}
              onChange={(e) => setWet(Number(e.target.value))}
              style={{ "--pos": `${wet * 100}%` } as React.CSSProperties}
            />
          </label>
        )}
        <label className="volume">
          <span>Volume</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={volume}
            onChange={(e) => setVolume(Number(e.target.value))}
            style={{ "--pos": `${volume * 100}%` } as React.CSSProperties}
          />
        </label>
        {err ? (
          <span className="load error">{err}</span>
        ) : started ? (
          <span
            className="load"
            title={
              "Share of the audio thread's time budget used by the simulation" +
              (light ? ". Running at 32 kHz on this device." : "")
            }
          >
            {Math.round(load * 100)} %{light && " · 32 kHz"}
          </span>
        ) : null}
      </div>
    </header>
  );
}

function ViewToggles() {
  const view = useStore((s) => s.view);
  const setView = useStore((s) => s.setView);
  return (
    <div className="view-toggles">
      <Toggle label="3D" checked={view.threeD} onChange={(v) => setView({ threeD: v })} />
      <Toggle label="Pressure" checked={view.pressure} onChange={(v) => setView({ pressure: v })} />
      <Toggle label="Airflow" checked={view.particles} onChange={(v) => setView({ particles: v })} />
      <Toggle label="Calipers" checked={view.calipers} onChange={(v) => setView({ calipers: v })} />
      <Toggle label="Grid" checked={view.grid} onChange={(v) => setView({ grid: v })} />
    </div>
  );
}

/** The body, in the head's header: three presets and the triangle between them. */
function BodyControl() {
  const body = useStore((s) => s.body);
  const setBody = useStore((s) => s.setBody);
  return (
    <div className="body-control">
      <Segmented<BodyName>
        label="Body"
        value={presetOf(body)}
        onChange={(b) => setBody(PRESETS[b])}
        options={[
          { value: "male", label: "Male" },
          { value: "female", label: "Female" },
          { value: "child", label: "Child" },
        ]}
      />
      <BodyPad />
    </div>
  );
}

/** The tall left screen: the vocal tract face with live speech readouts. */
function LeftScreen() {
  const threeD = useStore((s) => s.view.threeD);
  const Face = threeD ? AnatomyView3D : AnatomyView;
  return (
    <Screen className="left" focus lead={<BodyControl />} label="Live vocal tract" tools={<ViewToggles />}>
      <Suspense fallback={null}>
        <Face slots={speechSlots} info={speechInfo} overlay={speechWords} />
      </Suspense>
    </Screen>
  );
}

export function App() {
  return (
    <div className={`app text-colors mode-speak${inPlugin ? " in-plugin" : ""}`}>
      <TopBar />
      <main className="wall wall-speak">
        <LeftScreen />
        <SpeakRight />
      </main>
      {inPlugin && <ResizeGrip />}
    </div>
  );
}
