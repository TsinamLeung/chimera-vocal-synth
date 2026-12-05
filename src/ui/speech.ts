/**
 * Main-thread Sinitic TTS speech planning: narrow IPA / Jyutping++ / Tâi-lô → phrases → gestural plan → worklet.
 */
import { create } from "zustand";
import { inPlugin } from "../audio/pluginBridge.ts";
import type { BodyMix, Gesture } from "../wasm/types.ts";
import { EnglishG2P, finnishPhrases, planPhrases, tokenizeIpa, turkishPhrases, type Lang, type Plan, type Phrase, type Segment } from "../wasm/engine.ts";
import { engine } from "../audio/AudioEngine.ts";
import { ipaPhraseEntries } from "./skipped.ts";
import { wordSpans, type WordSpan } from "./words.ts";
import { DEFAULT_SINITIC_IPA, toNarrowIpa, type SiniticInputMode } from "./sinitic.ts";

export const g2p = new EnglishG2P();

const CHAO_BAR = ["", "˩", "˨", "˧", "˦", "˥"];

interface SpeechState {
  text: string;
  /** active input mode: narrow IPA, Jyutping++, or Tâi-lô */
  inputMode: SiniticInputMode;
  /** kept for plugin compatibility: true when speaking narrow IPA */
  ipa: boolean;
  rate: number;
  /** in the plugin: the lines a note says, and the next one */
  lines: string[];
  cursor: number;
  edit: (e: { text?: string; ipa?: boolean; inputMode?: SiniticInputMode; rate?: number }) => void;
  setCursor: (i: number) => void;
}

export const useSpeech = create<SpeechState>((set) => ({
  text: DEFAULT_SINITIC_IPA,
  inputMode: "ipa",
  ipa: true,
  rate: 1,
  lines: [],
  cursor: 0,
  edit: (e) => {
    set(e);
    if (inPlugin) engine.pluginSpeech({ text: e.text, ipa: e.ipa, rate: e.rate });
  },
  setCursor: (i) => {
    set({ cursor: i });
    engine.pluginSpeechCursor(i);
  },
}));

export interface SpokenPlan {
  plan: Plan;
  /** worklet-clock offset of the plan's time 0 (set when the worklet confirms) */
  offset: number | null;
  id: number;
  transcription: string;
  /** each word's span in the plan */
  words: WordSpan[];
}

let current: SpokenPlan | null = null;
/** the plan a stop cut short: its words are no longer being said */
let cutId = -1;
const listeners = new Set<(p: SpokenPlan | null) => void>();
engine.onPlanned((m) => {
  if (current && m.id === current.id) {
    current = { ...current, offset: m.t0 };
    for (const l of listeners) l(current);
  }
});

export function onPlan(l: (p: SpokenPlan | null) => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function currentPlan(): SpokenPlan | null {
  return current;
}

export function ipaToPhrases(text: string): { segments: Segment[]; intonation: "statement" | "question" | "flat"; pause: number; words: string[] }[] {
  return ipaPhraseEntries(text)
    .map((p) => ({
      segments: tokenizeIpa(p.text),
      intonation: p.intonation,
      pause: p.pause,
      words: [],
    }))
    .filter((p) => p.segments.length > 0);
}

/** Render narrow IPA segments (including diacritics and 5-level Chao tone bars) for live display. */
export function transcribe(phrases: { segments: Segment[]; intonation?: string }[]): string {
  return phrases
    .map((p) => {
      const segs = p.segments;
      let out = "";
      let pendingTone = "";
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (s.ipa === "_") {
          out += ", ";
          continue;
        }
        let tok = "";
        if (s.stress === 1) tok += "ˈ";
        else if (s.stress === 2) tok += "ˌ";
        if (s.prenasal) tok += s.ipa === "b" || s.ipa === "p" ? "ᵐ" : s.ipa === "g" || s.ipa === "k" ? "ᵑ" : "ⁿ";
        tok += s.ipa;
        if (s.nasalized) tok += "\u0303";
        if (s.syllabic) tok += s.ipa === "ŋ" ? "\u030D" : "\u0329";
        if (s.creaky) tok += "\u0330";
        if (s.labialized) tok += "ʷ";
        if (s.palatalized) tok += "ʲ";
        if (s.aspirated) tok += "ʰ";
        if (s.breathy) tok += "ʱ";
        if (s.unreleased) tok += "\u031A";
        if (s.length && s.length >= 1.5) tok += "ː";
        else if (s.length && s.length >= 1.2) tok += "ˑ";
        if (s.tone && s.tone.length) {
          pendingTone = s.tone.map((lv) => CHAO_BAR[lv] ?? "").join("");
        }
        out += tok;
        if (s.wordEnd || i === segs.length - 1) {
          if (pendingTone) {
            out += pendingTone;
            pendingTone = "";
          }
          if (s.wordEnd) out += " ";
        }
      }
      return out.trim() + (p.intonation === "question" ? "?" : "");
    })
    .join(" | ");
}

export function speakPhrases(
  phrases: { segments: Segment[]; intonation?: "statement" | "question" | "flat"; pause?: number; words?: string[] }[],
  o: { body: BodyMix; rate: number; f0: number; englishSpeech?: boolean; siniticIpa?: boolean },
): SpokenPlan {
  const plan = planPhrases(phrases, { ...o, t0: 0 });
  const id = engine.schedule({
    gestures: plan.gestures.map((g: Gesture) => ({ ...g, targets: { ...g.targets } })),
    segments: plan.segments,
    end: plan.end,
  });
  current = { plan, offset: null, id, transcription: transcribe(phrases), words: wordSpans(phrases, plan) };
  for (const l of listeners) l(current);
  return current;
}

/** Say text: narrow Sinitic IPA, Jyutping++, Tâi-lô, or fallback G2P. */
export async function speakText(
  text: string,
  o: { ipa: boolean; inputMode?: SiniticInputMode; lang?: Lang; body: BodyMix; rate: number; f0: number },
): Promise<SpokenPlan | null> {
  if (!text.trim()) return null;
  const mode: SiniticInputMode | null = o.inputMode ?? (o.ipa ? "ipa" : null);
  if (mode) {
    const ipaText = toNarrowIpa(text, mode);
    const phrases = ipaToPhrases(ipaText);
    if (!phrases.length) return null;
    return speakPhrases(phrases, { body: o.body, rate: o.rate, f0: o.f0, siniticIpa: true, englishSpeech: false });
  }
  let phrases: Phrase[];
  if (o.lang === "tr") phrases = turkishPhrases(text);
  else if (o.lang === "fi") phrases = finnishPhrases(text);
  else {
    try {
      await g2p.load();
    } catch {
      // dictionary unavailable: the letter-to-sound rules still work
    }
    phrases = g2p.toPhrases(text);
  }
  if (!phrases.length) return null;
  return speakPhrases(phrases, { body: o.body, rate: o.rate, f0: o.f0, englishSpeech: (o.lang ?? "en") === "en" });
}

export function stopSpeaking(): void {
  engine.stopSpeech();
  if (current) cutId = current.id;
}

/** Whether an utterance is sounding: scheduled (or waiting for the worklet) and not over or stopped. */
export function speakingNow(): boolean {
  const p = current;
  if (!p || p.id === cutId) return false;
  const t = engine.voiceClock();
  if (p.offset === null || t === null) return true;
  return t - p.offset < p.plan.end;
}

/** The word being spoken now (null between words and once the speech is over or stopped). */
export function spokenWordNow(): { key: string; text: string } | null {
  const p = current;
  const t = engine.voiceClock();
  if (!p || p.offset === null || t === null || p.id === cutId) return null;
  const pt = t - p.offset;
  const i = p.words.findIndex((w) => pt >= w.t0 && pt < w.t1 + 0.05);
  return i < 0 ? null : { key: `${p.id}:${i}`, text: p.words[i].text };
}

// ---- in the plugin: what Rust is saying

const NOT_SPEAKING = -1, SAYING_PAD = -2;
let spokenSerial = -1;

export async function followSpoken(serial: number, line: number, generation: number, t0: number): Promise<void> {
  if (serial === spokenSerial) return;
  spokenSerial = serial;
  if (current) cutId = current.id;
  if (line === NOT_SPEAKING) return;
  const r = await fetch(line === SAYING_PAD ? "/speech/pad" : `/speech/${line}`, { cache: "no-store" });
  if (!r.ok) return;
  const got = (await r.json()) as { generation: number; phrases: Phrase[]; plan: Plan };
  if (got.generation !== generation || serial !== spokenSerial) return;
  current = { plan: got.plan, offset: t0, id: serial, transcription: transcribe(got.phrases), words: wordSpans(got.phrases, got.plan) };
  for (const l of listeners) l(current);
}
