import { useEffect, useMemo, useRef, useState } from "react";
import { skippedLines } from "../skipped.ts";
import { useStore } from "../store.ts";
import { speakText, speakPhrases, stopSpeaking, onPlan, currentPlan, spokenWordNow, speakingNow, useSpeech } from "../speech.ts";
import { mouthWords } from "../mouthWords.ts";
import { tokenizeIpa } from "../../wasm/engine.ts";
import { SINITIC_PRESETS, toNarrowIpa, type SiniticInputMode } from "../sinitic.ts";
import { Menu, Slider } from "./Controls.tsx";
import { Chip, Screen } from "./Screen.tsx";
import { ActionBar, PrimaryButton } from "./ActionBar.tsx";
import { ScoreView, planNow } from "./ScoreView.tsx";
import { TubeView } from "./TubeView.tsx";
import { Stroboscope } from "./Stroboscope.tsx";
import type { InfoFn, SlotsFn } from "./AnatomyView.tsx";
import { V } from "../colors.ts";
import { engine } from "../../audio/AudioEngine.ts";
import { inPlugin } from "../../audio/pluginBridge.ts";

type PadKind = "onset" | "coda" | "vowel" | "tone" | "mark";

interface PadRow {
  label: string;
  kind: PadKind;
  keys: string[];
}

const PAD_ROWS: PadRow[] = [
  {
    label: "Stop",
    kind: "onset",
    keys: [
      "p", "pʰ", "b", "ɓ", "ᵐb", "ᵐp",
      "t", "tʰ", "d", "ɗ", "ⁿd", "ⁿt", "t̪", "d̪",
      "ʈ", "ɖ", "c", "ɟ", "ʄ",
      "k", "kʰ", "g", "ɠ", "ᵑg", "ᵑk", "kʷ", "kʷʰ",
      "q", "ɢ", "ʔ",
    ],
  },
  {
    label: "Affr",
    kind: "onset",
    keys: ["ts", "tsʰ", "dz", "tʃ", "tʃʰ", "dʒ", "tɕ", "tɕʰ", "dʑ", "tʂ", "tʂʰ", "dʐ", "pf"],
  },
  {
    label: "Fric",
    kind: "onset",
    keys: [
      "ɸ", "β", "f", "v", "θ", "ð",
      "s", "z", "ʃ", "ʒ", "ɕ", "ʑ", "ʂ", "ʐ",
      "ç", "ʝ", "x", "ɣ", "χ", "ʁ", "ħ", "ʕ", "h", "ɦ",
      "ɬ", "ɮ",
    ],
  },
  {
    label: "Nas · Liq",
    kind: "onset",
    keys: [
      "m", "ɱ", "n", "ɳ", "ɲ", "ȵ", "ŋ", "ɴ",
      "ɾ", "ɽ", "r", "ʀ", "ʙ", "ɹ", "ɻ",
      "l", "l̪", "ɫ", "ɭ", "ʎ", "ld",
      "ʋ", "j", "ɥ", "w", "ɰ",
    ],
  },
  {
    label: "Coda",
    kind: "coda",
    keys: ["p̚", "t̚", "k̚", "ʔ", "pʰ", "tʰ", "kʰ"],
  },
  {
    label: "Vowel",
    kind: "vowel",
    keys: [
      "i", "y", "ɨ", "ʉ", "ɯ", "u", "ɪ", "ʏ", "ʊ",
      "e", "ø", "ɘ", "ɵ", "ɤ", "o", "ə", "ɛ", "œ", "ɜ", "ʌ", "ɔ",
      "æ", "ɐ", "a", "ɑ", "ɒ", "ɶ", "ᴀ", "ᴇ", "ɿ", "ʅ", "ʮ", "ʯ",
      "ã", "ĩ", "ũ", "ẽ", "õ", "ɛ̃", "ɔ̃", "m̩", "n̩", "ŋ̍",
    ],
  },
  {
    label: "Tone",
    kind: "tone",
    keys: ["˥", "˦", "˧", "˨", "˩", "˥˥", "˧˥", "˧˧", "˨˩", "˩˧", "˨˨", "˥˩", "˨˦", "˧˨"],
  },
  {
    label: "Mark",
    kind: "mark",
    keys: ["ʰ", "ʱ", "\u031A", "ʷ", "ʲ", "\u0303", "ː", "ˑ", "\u0329", "\u032A", "\u031F", "\u0320", "\u031D", "\u031E", "\u0330", "ˀ"],
  },
];

/** Display glyph for combining marks so buttons remain legible. */
function keyDisplay(sym: string, kind: PadKind): string {
  if (kind === "mark" && /^[\u0300-\u036f]$/.test(sym)) return `◌${sym}`;
  return sym;
}

/** the segment sounding now in the current utterance */
function soundingSegment(): string | null {
  const sp = currentPlan();
  const now = planNow(sp);
  if (!sp || now < 0) return null;
  return sp.plan.segments.find((s) => now >= s.t0 && now < s.t1)?.ipa ?? null;
}

/** the word being spoken, at the mouth */
export const speechWords = mouthWords(spokenWordNow, V.white);

export const speechSlots: SlotsFn = (_m, a, f) => {
  const sound = soundingSegment();
  const lips = a.lipAp < 0.05 ? "Closed" : a.lipWidth < 0.55 ? "Round" : a.lipAp > 1.3 ? "Open" : "Spread";
  return [
    sound ? { label: "IPA", value: sound, color: V.green, ipa: true } : { label: "IPA", value: "-", color: V.green },
    { label: "Jaw", value: a.jaw.toFixed(1), unit: "cm", color: V.red },
    { label: "Lips", value: lips, color: V.pink },
    { label: "Velum", value: f.velumPort > 0.02 ? "Open" : "Shut", color: V.white },
  ];
};

/** what the voice is doing: voiced or not, where the noise is, the lungs */
export const speechInfo: InfoFn = (m, _f, tele) => {
  if (!tele) return [];
  const t = tele.t;
  const out = [t.voicing > 0.3 ? `f0 ${t.f0.toFixed(0)} Hz` : "Voiceless"];
  if (t.noiseLevel > 1 && t.noiseNode >= 0) {
    const s = m.branchS(t.noiseNode, t.phLen, t.orLen);
    if (s >= 0) out.push(`Noise ${s.toFixed(1)} cm`);
  }
  out.push(`pL ${t.pLung.toFixed(1)} cmH₂O`);
  return out;
};

function SiniticIpaPad(props: { onKey: (sym: string, kind: PadKind) => void }) {
  const [now, setNow] = useState<string | null>(null);
  useEffect(() => {
    const id = setInterval(() => setNow(engine.latest ? soundingSegment() : null), 60);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="sinitic-pad">
      {PAD_ROWS.map((row) => (
        <div key={row.label} className="sinitic-row">
          <span className="sinitic-row-label">{row.label}</span>
          <div className="sinitic-keys" role="group" aria-label={row.label}>
            {row.keys.map((sym, i) => (
              <button
                key={`${row.label}-${i}`}
                type="button"
                className={`sinitic-key${sym === now ? " now" : ""}`}
                onClick={() => props.onKey(sym, row.kind)}
              >
                {keyDisplay(sym, row.kind)}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Whether speech is sounding, polled each frame (re-renders only when it changes). */
function useSpeaking(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      setOn(speakingNow());
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  return on;
}

/** In the plugin: the lines a note says, with the next one marked. */
function Lines() {
  const lines = useSpeech((s) => s.lines);
  const cursor = useSpeech((s) => s.cursor);
  const setCursor = useSpeech((s) => s.setCursor);
  return (
    <div className="syllables say-lines" role="group" aria-label="Lines">
      {lines.map((l, i) => (
        <button
          key={i}
          className={`syl say-line${i === cursor ? " next" : ""}`}
          onClick={() => setCursor(i)}
          aria-current={i === cursor ? "step" : undefined}
        >
          {l}
        </button>
      ))}
      {!lines.length && <span className="dim">-</span>}
      <Chip toggle={false} className="from-start" onClick={() => setCursor(0)} disabled={cursor === 0}>
        0
      </Chip>
    </div>
  );
}

const INPUT_MODES: { value: SiniticInputMode; label: string }[] = [
  { value: "ipa", label: "IPA" },
  { value: "jyutping", label: "J++" },
  { value: "tailo", label: "Tâi-lô" },
];

export function SpeakRight() {
  const body = useStore((s) => s.body);
  const f0 = useStore((s) => s.source.f0);
  const setSource = useStore((s) => s.setSource);
  const start = useStore((s) => s.start);
  const { text, inputMode, rate, edit } = useSpeech();
  const taRef = useRef<HTMLTextAreaElement>(null);

  const [busy, setBusy] = useState(false);
  const [trans, setTrans] = useState(currentPlan()?.transcription ?? "");
  const [padAction, setPadAction] = useState<"insert" | "audition">("insert");
  const [vowel, setVowel] = useState("ɑ");
  const speaking = useSpeaking();

  useEffect(() => onPlan((p) => setTrans(p?.transcription ?? "")), []);

  const effectiveIpa = useMemo(() => toNarrowIpa(text, inputMode), [text, inputMode]);
  const skipped = useMemo(() => skippedLines(effectiveIpa), [effectiveIpa]);

  const speak = async () => {
    if (inPlugin) return engine.pluginSpeak();
    setBusy(true);
    try {
      await start();
      if (!useStore.getState().started) return;
      await speakText(text, { ipa: true, inputMode, body, rate, f0 });
    } finally {
      setBusy(false);
    }
  };

  const insertAtCaret = (sym: string) => {
    const ta = taRef.current;
    if (inputMode !== "ipa") {
      const next = effectiveIpa ? `${effectiveIpa}${sym}` : sym;
      edit({ text: next, inputMode: "ipa", ipa: true });
      requestAnimationFrame(() => {
        if (!ta) return;
        ta.focus();
        ta.setSelectionRange(next.length, next.length);
      });
      return;
    }
    const startPos = ta?.selectionStart ?? text.length;
    const endPos = ta?.selectionEnd ?? text.length;
    const next = text.slice(0, startPos) + sym + text.slice(endPos);
    edit({ text: next });
    const caret = startPos + sym.length;
    requestAnimationFrame(() => {
      if (!ta) return;
      ta.focus();
      ta.setSelectionRange(caret, caret);
    });
  };

  const auditionKey = async (sym: string, kind: PadKind) => {
    if (kind === "mark") {
      insertAtCaret(sym);
      return;
    }
    let sample: string;
    if (kind === "coda") sample = `${vowel}${sym}˥`;
    else if (kind === "tone") sample = `${vowel}${sym}`;
    else if (kind === "vowel") sample = `${sym}˥˥`;
    else sample = `${sym}${vowel}˥˥`;

    if (inPlugin) return engine.pluginSayIpa(sample);
    await start();
    if (!useStore.getState().started) return;
    speakPhrases([{ segments: tokenizeIpa(sample), intonation: "flat" }], {
      body,
      rate,
      f0,
      siniticIpa: true,
      englishSpeech: false,
    });
  };

  const handlePadKey = (sym: string, kind: PadKind) => {
    if (padAction === "insert") insertAtCaret(sym);
    else void auditionKey(sym, kind);
  };

  const press = () => (speaking ? stopSpeaking() : void speak());

  const placeholder =
    inputMode === "jyutping"
      ? "gwong2 zau1 waa6 · slaa1 njin4 bbaa1 · aa:55"
      : inputMode === "tailo"
        ? "li51-ho51-bo24? tsiah:5 pa51 bue33?"
        : "li˥˩ ho˥˩ bo˨˦? · pa˥˥ pʰa˥˥ ba˥˥ · sɐp̚˥";

  return (
    <div className="right right-speak">
      <ActionBar label="Speak" onSpace={press}>
        <PrimaryButton label="Speak" playing={speaking} busy={busy ? "…" : null} onClick={press} />
        {!inPlugin && (
          <Menu
            label="Presets"
            value=""
            options={[
              { value: "", label: "IPA / Presets", disabled: true },
              ...SINITIC_PRESETS.map((p) => ({ value: p.id, label: p.label })),
            ]}
            onChange={(id) => {
              const p = SINITIC_PRESETS.find((x) => x.id === id);
              if (p) edit({ text: p.text, inputMode: p.mode, ipa: true });
            }}
          />
        )}
        <div className="act-slider">
          <Slider label="Rate" value={rate} min={0.5} max={1.8} onChange={(v) => edit({ rate: v })} format={(v) => `${v.toFixed(2)}×`} />
        </div>
        <div className="act-slider">
          <Slider label="f0" value={f0} min={65} max={360} step={1} onChange={(v) => setSource({ f0: v })} format={(v) => `${Math.round(v)} Hz`} />
        </div>
        <div className="mode-chips" role="group" aria-label="Input mode">
          {INPUT_MODES.map((m) => (
            <Chip
              key={m.value}
              on={inputMode === m.value}
              onClick={() => edit({ inputMode: m.value, ipa: true })}
              className="ipa-chip"
            >
              {m.label}
            </Chip>
          ))}
        </div>
      </ActionBar>

      <Screen className="s-say" label="IPA">
        <div className={`say${inPlugin ? " say-lined" : ""}`}>
          <div className="say-row">
            <textarea
              ref={taRef}
              value={text}
              onChange={(e) => edit({ text: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  void speak();
                }
                e.stopPropagation();
              }}
              rows={2}
              spellCheck={false}
              aria-label="Sinitic IPA input"
              placeholder={placeholder}
            />
          </div>
          {inputMode !== "ipa" && (
            <div className="ipa-preview">
              <span className="ipa-preview-text">/{effectiveIpa || "—"}/</span>
              <Chip
                toggle={false}
                className="ipa-chip"
                onClick={() => edit({ text: effectiveIpa, inputMode: "ipa", ipa: true })}
              >
                → IPA
              </Chip>
            </div>
          )}
          <div className="say-row">
            <div className="say-read">
              <p className="transcription" aria-live="polite">
                {trans ? `/${trans}/` : ""}
              </p>
              <div className="say-skipped" aria-live="polite">
                {skipped.map((l) => (
                  <p key={l.what}>
                    {l.what}: <span className="say-skipped-sym">{l.symbols.join(" ")}</span>
                  </p>
                ))}
              </div>
            </div>
          </div>
          {inPlugin && <Lines />}
        </div>
      </Screen>

      <Screen watch className="s-score" title="Score">
        <ScoreView />
      </Screen>

      <Screen
        className="s-chart"
        title="IPA"
        tools={
          <div className="pad-tools">
            <div className="mode-chips" role="group" aria-label="Pad action">
              <Chip on={padAction === "insert"} onClick={() => setPadAction("insert")} className="ipa-chip">
                Insert
              </Chip>
              <Chip on={padAction === "audition"} onClick={() => setPadAction("audition")} className="ipa-chip">
                Audition
              </Chip>
            </div>
            {padAction === "audition" && (
              <div className="vowel-pick" role="group" aria-label="Audition vowel">
                {["ɑ", "i", "u", "ə"].map((v) => (
                  <Chip key={v} on={vowel === v} onClick={() => setVowel(v)} className="ipa-chip">
                    {v}
                  </Chip>
                ))}
              </div>
            )}
          </div>
        }
      >
        <SiniticIpaPad onKey={handlePadKey} />
      </Screen>

      <Screen watch className="s-tube" title="Tube" sub="Glottis to lips">
        <TubeView />
      </Screen>

      <Screen watch className="s-folds" title="Folds" sub="100×">
        <Stroboscope />
      </Screen>
    </div>
  );
}
