/** What the Speak box tells a person about IPA the engine will not say as written. */
import { skippedIpa, type SkippedIpa } from "../wasm/engine.ts";

export interface IpaPhraseEntry {
  text: string;
  intonation: "statement" | "question" | "flat";
  pause: number;
}

/**
 * Split IPA text into connected phrases with sentence intonation.
 * - `.` inside a token (e.g. `ta˥˥.tʰa˥˥`) stays as an intra-phrase syllable boundary.
 * - `?` / `？` ends a question phrase (lifts final tone register).
 * - `,` / `，` / `、` / `|` / `;` / `；` ends a continuing clause (`flat`, shorter pause).
 * - `。` / `!` / `！` / newline / `. ` ends a statement phrase.
 */
export function ipaPhraseEntries(text: string): IpaPhraseEntry[] {
  const out: IpaPhraseEntry[] = [];
  let buf = "";
  const flush = (intonation: "statement" | "question" | "flat", pause: number) => {
    const trimmed = buf.trim();
    if (trimmed) out.push({ text: trimmed, intonation, pause });
    buf = "";
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "?" || ch === "？") {
      flush("question", 0.30);
    } else if (ch === "!" || ch === "！" || ch === "。" || ch === "\n") {
      flush("statement", 0.28);
    } else if (ch === "," || ch === "，" || ch === "、" || ch === ";" || ch === "；" || ch === "|") {
      flush("flat", 0.15);
    } else if (ch === "." && (i + 1 === text.length || /\s/.test(text[i + 1]))) {
      flush("statement", 0.26);
    } else {
      buf += ch;
    }
  }
  flush("statement", 0.26);
  return out;
}

/** the pieces of IPA text that become phrases */
export function ipaPhraseTexts(text: string): string[] {
  return ipaPhraseEntries(text).map((p) => p.text);
}

/** One line of the notice: what the engine did with `symbols`. */
export interface SkippedLine {
  what: string;
  symbols: string[];
}

/** The notice's lines for IPA typed into Speak, one per kind that is not empty (none: nothing is skipped). */
export function skippedLines(text: string): SkippedLine[] {
  // the phrase separators are structure, as the Speak box reads them: check what it says, not them
  return skippedLinesOf(skippedIpa(ipaPhraseTexts(text).join(" | ")));
}

export function skippedLinesOf(r: SkippedIpa): SkippedLine[] {
  const out: SkippedLine[] = [];
  if (r.unknown.length) out.push({ what: "Not said", symbols: r.unknown });
  if (r.noSound.length) out.push({ what: "No sound yet", symbols: r.noSound });
  if (r.ignoredMarks.length) out.push({ what: "Mark ignored", symbols: r.ignoredMarks });
  return out;
}

/** a line as plain text (`Not said: ɕ ˥`) */
export function skippedText(l: SkippedLine): string {
  return `${l.what}: ${l.symbols.join(" ")}`;
}
