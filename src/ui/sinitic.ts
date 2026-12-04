/**
 * Sinitic phonology helpers:
 * - Jyutping++ (泛粵拼 / Extended Jyutping) → narrow IPA with 5-level Chao tone bars
 * - Tâi-lô / POJ (with 5-level & tone-point support, no tone sandhi) → narrow IPA
 * - Curated narrow-IPA dialect presets (Southern Min, Hainan Min, Leizhou Min, Cantonese)
 */

export type SiniticInputMode = "ipa" | "jyutping" | "tailo";

const CHAO: Record<string, string> = {
  "1": "˩",
  "2": "˨",
  "3": "˧",
  "4": "˦",
  "5": "˥",
  "¹": "˩",
  "²": "˨",
  "³": "˧",
  "⁴": "˦",
  "⁵": "˥",
  "˩": "˩",
  "˨": "˨",
  "˧": "˧",
  "˦": "˦",
  "˥": "˥",
};

/** Convert a 5-level tone string (digits 1-5, superscripts ¹-⁵, or Chao bars ˩-˥) to Chao bars. */
export function toChao(raw: string): string {
  let out = "";
  for (const ch of raw) {
    if (CHAO[ch]) out += CHAO[ch];
  }
  return out;
}

/** Add combining tilde (U+0303) to vowel symbols in an IPA rhyme string. */
function nasalizeIpa(ipa: string): string {
  return ipa.replace(/([aɑɐeɛəiɪoɔɵœuʊyɨɯɤᴀᴇ])/g, "$1\u0303");
}

// ============================================================================
// Jyutping++ (泛粵拼 / Extended Jyutping) → Narrow IPA
// ============================================================================

/** Longest-first Jyutping++ initials (standard LSHK 19 + Yue dialect J++ extensions). */
const JPP_INITIALS: [string, string][] = [
  ["ngw", "ŋʷ"],
  ["tsh", "tsʰ"],
  ["gw", "kʷ"],
  ["kw", "kʷʰ"],
  ["ng", "ŋ"],
  ["nj", "ȵ"],
  ["ny", "ȵ"],
  ["sl", "ɬ"],
  ["lh", "ɬ"],
  ["zj", "tɕ"],
  ["cj", "tɕʰ"],
  ["sj", "ɕ"],
  ["dj", "dʑ"],
  ["zh", "tʃ"],
  ["ch", "tʃʰ"],
  ["sh", "ʃ"],
  ["dz", "dz"],
  ["ts", "ts"],
  ["bb", "ɓ"],
  ["mb", "ɓ"],
  ["dd", "ɗ"],
  ["nd", "ɗ"],
  ["bh", "b"],
  ["dh", "d"],
  ["gh", "g"],
  ["kh", "x"],
  ["hw", "hʷ"],
  ["b", "p"],
  ["p", "pʰ"],
  ["m", "m"],
  ["f", "f"],
  ["v", "v"],
  ["d", "t"],
  ["t", "tʰ"],
  ["n", "n"],
  ["l", "l"],
  ["g", "k"],
  ["k", "kʰ"],
  ["h", "h"],
  ["w", "w"],
  ["z", "ts"],
  ["c", "tsʰ"],
  ["s", "s"],
  ["j", "j"],
  ["r", "z"],
  ["q", "ʔ"],
];

/** Exact Jyutping & Jyutping++ finals table (narrow IPA aligned with jyutping.org / Jyutdict J++). */
const JPP_FINALS: Record<string, string> = {
  // Syllabic nasals
  m: "m̩",
  n: "n̩",
  ng: "ŋ̍",
  // aa [aː]
  aa: "aː", aai: "aːi", aau: "aːu", aam: "aːm", aan: "aːn", aang: "aːŋ",
  aap: "aːp̚", aat: "aːt̚", aak: "aːk̚", aaq: "aːʔ", aah: "aːʔ",
  // a [ɐ]
  a: "ɐ", ai: "ɐi", au: "ɐu", am: "ɐm", an: "ɐn", ang: "ɐŋ",
  ap: "ɐp̚", at: "ɐt̚", ak: "ɐk̚", aq: "ɐʔ", ah: "ɐʔ",
  // ae [æː] (J++ 二等韻)
  ae: "æː", aei: "æːi", aeu: "æːu", aem: "æːm", aen: "æːn", aeng: "æːŋ",
  aep: "æːp̚", aet: "æːt̚", aek: "æːk̚", aeq: "æːʔ",
  // e [ɛː / e]
  e: "ɛː", ei: "ei", eu: "ɛːu", em: "ɛːm", en: "ɛːn", eng: "ɛːŋ",
  ep: "ɛːp̚", et: "ɛːt̚", ek: "ɛːk̚", eq: "ɛːʔ",
  // ee [eː] (J++ close-mid long e)
  ee: "eː", eei: "eːi", eeu: "eːu", eem: "eːm", een: "eːn", eeng: "eːŋ",
  eep: "eːp̚", eet: "eːt̚", eek: "eːk̚", eeq: "eːʔ",
  // i [iː / ɪ]
  i: "iː", iu: "iːu", im: "iːm", in: "iːn", ing: "ɪŋ",
  ip: "iːp̚", it: "iːt̚", ik: "ɪk̚", iq: "iːʔ",
  // ii [ɿ / iː] (J++ apical / long i)
  ii: "ɿ",
  // o [ɔː / o]
  o: "ɔː", oi: "ɔːi", ou: "ou", om: "ɔːm", on: "ɔːn", ong: "ɔːŋ",
  op: "ɔːp̚", ot: "ɔːt̚", ok: "ɔːk̚", oq: "ɔːʔ",
  // oo [oː] (J++ close-mid long o)
  oo: "oː", ooi: "oːi", oou: "oːu", oom: "oːm", oon: "oːn", oong: "oːŋ",
  oop: "oːp̚", oot: "oːt̚", ook: "oːk̚", ooq: "oːʔ",
  // u [uː / ʊ]
  u: "uː", ui: "uːi", um: "ʊm", un: "uːn", ung: "ʊŋ",
  up: "ʊp̚", ut: "uːt̚", uk: "ʊk̚", uq: "uːʔ",
  uu: "uː",
  // oe [œː]
  oe: "œː", oei: "œːy", oeu: "œːu", oem: "œːm", oen: "œːn", oeng: "œːŋ",
  oep: "œːp̚", oet: "œːt̚", oek: "œːk̚", oeq: "œːʔ",
  // eo [ɵ]
  eo: "ɵ", eoi: "ɵy", eou: "ɵu", eom: "ɵm", eon: "ɵn", eong: "ɵŋ",
  eop: "ɵp̚", eot: "ɵt̚", eok: "ɵk̚", eoq: "ɵʔ",
  // yu / y [yː]
  yu: "yː", yui: "yːi", yum: "yːm", yun: "yːn", yung: "yːŋ",
  yup: "yːp̚", yut: "yːt̚", yuk: "yːk̚", yuq: "yːʔ",
  y: "yː", yn: "yːn", yt: "yːt̚",
  // schwa / central (J++ extensions)
  er: "ə", ev: "ə",
  // Dialectal medial finals (J++ non-GZ Yue)
  ia: "ia", iaa: "iaː", iai: "iɐi", iau: "iɐu", iam: "iɐm", ian: "iɐn", iang: "iɐŋ",
  iap: "iɐp̚", iat: "iɐt̚", iak: "iɐk̚",
  ie: "iɛ", ien: "iɛn", iet: "iɛt̚", ieng: "iɛŋ", iek: "iɛk̚",
  io: "iɔ", ion: "iɔn", iot: "iɔt̚", iong: "iɔŋ", iok: "iɔk̚",
  ua: "ua", uaa: "uaː", uai: "uɐi", uan: "uɐn", uang: "uɐŋ", uat: "uɐt̚", uak: "uɐk̚",
  ue: "uɛ", uen: "uɛn", uet: "uɛt̚",
  uo: "uɔ", uon: "uɔn", uot: "uɔt̚",
  ya: "ya", ye: "yɛ", yen: "yɛn", yet: "yɛt̚",
};

const JPP_TONES: Record<string, [string, string]> = {
  // [open/sonorant tone, checked tone]
  "1": ["˥˥", "˥"],
  "1a": ["˥˧", "˥"],
  "1b": ["˥˥", "˥"],
  "2": ["˧˥", "˧˥"],
  "3": ["˧˧", "˧"],
  "4": ["˨˩", "˨˩"],
  "5": ["˩˧", "˩˧"],
  "6": ["˨˨", "˨"],
  "7": ["˥", "˥"],
  "8": ["˧", "˧"],
  "9": ["˨", "˨"],
};

function convertJppSyllable(raw: string): string {
  const token = raw.trim();
  if (!token) return "";

  // Extract tone suffix:
  // 1) Explicit Chao bars or superscripts: ˥˥, ⁵⁵
  // 2) Explicit tone-point after colon: :5, :55, :35, :214
  // 3) Multi-digit 5-level Chao sequence: 55, 53, 35, 33, 21, 13, 22, 214
  // 4) Jyutping++ category tone: 1a, 1b, 1..9
  let body = token;
  let chaoTone = "";
  let catTone = "";

  const mChao = body.match(/([˩˨˧˦˥¹²³⁴⁵]+)$/);
  if (mChao) {
    chaoTone = toChao(mChao[1]);
    body = body.slice(0, -mChao[1].length);
  } else {
    const mPoint = body.match(/:([1-5]{1,3})$/);
    if (mPoint) {
      chaoTone = toChao(mPoint[1]);
      body = body.slice(0, -mPoint[0].length);
    } else {
      const mMulti = body.match(/([1-5]{2,3})$/);
      if (mMulti) {
        chaoTone = toChao(mMulti[1]);
        body = body.slice(0, -mMulti[1].length);
      } else {
        const mCat = body.match(/([1-9][ab]?)$/i);
        if (mCat) {
          catTone = mCat[1].toLowerCase();
          body = body.slice(0, -mCat[1].length);
        }
      }
    }
  }

  let lower = body.toLowerCase();
  if (!lower) return chaoTone || token;

  // Optional nasalization suffix (-nn or ~)
  let nasal = false;
  if (lower.endsWith("nn") && lower.length > 2) {
    nasal = true;
    lower = lower.slice(0, -2);
  } else if (lower.endsWith("~")) {
    nasal = true;
    lower = lower.slice(0, -1);
  }

  // Optional explicit aspirated coda stop (-ph / -th / -kh)
  let aspiratedCoda = "";
  if (/(?:a|e|i|o|u|y)(p|t|k)h$/.test(lower)) {
    aspiratedCoda = lower.slice(-2, -1) + "ʰ";
    lower = lower.slice(0, -2);
  }

  // Standalone syllabic nasals (m, n, ng)
  let initIpa = "";
  let finalKey = lower;
  if (lower === "m" || lower === "n" || lower === "ng") {
    finalKey = lower;
  } else {
    for (const [k, ipa] of JPP_INITIALS) {
      if (lower.startsWith(k) && lower.length > k.length) {
        const rest = lower.slice(k.length);
        // Guard: don't strip 'ng' if rest isn't a vowel/rhyme start
        if (JPP_FINALS[rest] || /^[aeiouy]/.test(rest)) {
          initIpa = ipa;
          finalKey = rest;
          break;
        }
      }
    }
  }

  let finalIpa = JPP_FINALS[finalKey];
  if (!finalIpa) {
    // Fallback composition for arbitrary J++ vowel + coda combos
    finalIpa = finalKey
      .replace(/^aa/, "aː")
      .replace(/^ae/, "æː")
      .replace(/^ee/, "eː")
      .replace(/^oo/, "oː")
      .replace(/^oe/, "œː")
      .replace(/^eo/, "ɵ")
      .replace(/^yu/, "yː")
      .replace(/ng$/, "ŋ")
      .replace(/p$/, "p̚")
      .replace(/t$/, "t̚")
      .replace(/k$/, "k̚")
      .replace(/[qh]$/, "ʔ");
  }

  // Contextual apical ii: only ɿ after sibilants, else iː
  if (finalKey === "ii" && !/^(ts|tsʰ|s|z|tʃ|tʃʰ|ʃ|dz)$/.test(initIpa)) {
    finalIpa = "iː";
  }

  if (nasal) finalIpa = nasalizeIpa(finalIpa);
  if (aspiratedCoda) finalIpa += aspiratedCoda;

  const isChecked = /(?:p̚|t̚|k̚|ʔ|pʰ|tʰ|kʰ)$/.test(finalIpa);
  let tone = chaoTone;
  if (!tone && catTone && JPP_TONES[catTone]) {
    tone = isChecked ? JPP_TONES[catTone][1] : JPP_TONES[catTone][0];
  }

  return `${initIpa}${finalIpa}${tone}`;
}

export function jyutpingPlusPlusToIpa(input: string): string {
  // Split while preserving punctuation & clause/sentence boundaries (keep ':' inside tokens for tone-point notation)
  return input
    .split(/(\s+|[.,?!;|。，、？！；\n]+)/)
    .map((part) => {
      if (!part) return "";
      if (/^[\s.,?!;|。，、？！；\n]+$/.test(part)) return part;
      // Split hyphenated compounds into connected syllables (space-separated in IPA)
      if (part.includes("-")) {
        return part
          .split("-")
          .filter(Boolean)
          .map(convertJppSyllable)
          .join(" ");
      }
      return convertJppSyllable(part);
    })
    .join("")
    .replace(/\s{2,}/g, " ")
    .trim();
}

// ============================================================================
// Tâi-lô / POJ (with 5-level & tone-point support, NO tone sandhi) → Narrow IPA
// ============================================================================

const TAILO_INITIALS: [string, string][] = [
  ["tsh", "tsʰ"],
  ["chh", "tsʰ"],
  ["ph", "pʰ"],
  ["th", "tʰ"],
  ["kh", "kʰ"],
  ["ts", "ts"],
  ["ch", "ts"],
  ["ng", "ŋ"],
  ["bb", "ɓ"],
  ["dd", "ɗ"],
  ["mb", "ᵐb"],
  ["nd", "ⁿd"],
  ["p", "p"],
  ["b", "b"],
  ["m", "m"],
  ["t", "t"],
  ["d", "d"],
  ["l", "l"],
  ["n", "n"],
  ["k", "k"],
  ["g", "g"],
  ["h", "h"],
  ["s", "s"],
  ["j", "dz"],
  ["v", "v"],
  ["z", "z"],
  ["f", "f"],
  ["q", "ʔ"],
];

/** Literal citation 5-level Chao values for Tâi-lô tone categories 1-9 (no sandhi). */
const TAILO_CAT_TONES: Record<string, string> = {
  "1": "˥˥",
  "2": "˥˩",
  "3": "˨˩",
  "4": "˧˨",
  "5": "˨˦",
  "6": "˨˨",
  "7": "˧˧",
  "8": "˥",
  "9": "˧˥",
};

/** Strip Unicode Tâi-lô / POJ tone diacritics and return { plain, toneCat, openO, nasal }. */
function parseTailoDiacritics(raw: string): { plain: string; toneCat: string; openO: boolean; nasal: boolean } {
  const nfd = raw.normalize("NFD");
  let plain = "";
  let toneCat = "";
  let openO = false;
  let nasal = false;
  for (const ch of nfd) {
    const code = ch.charCodeAt(0);
    if (code === 0x0301) toneCat = "2"; // acute: á
    else if (code === 0x0300) toneCat = "3"; // grave: à
    else if (code === 0x0302) toneCat = "5"; // circumflex: â
    else if (code === 0x030c) toneCat = "6"; // caron: ǎ
    else if (code === 0x0304) toneCat = "7"; // macron: ā
    else if (code === 0x030d) toneCat = "8"; // vertical line above: a̍
    else if (code === 0x030b) toneCat = "9"; // double acute: a̋
    else if (code === 0x0358) openO = true; // POJ dot above right: o͘ → ɔ
    else if (ch === "ⁿ") nasal = true;
    else plain += ch;
  }
  return { plain, toneCat, openO, nasal };
}

function convertTailoSyllable(raw: string): string {
  const token = raw.trim();
  if (!token) return "";

  const { plain, toneCat: diacTone, openO, nasal: supNasal } = parseTailoDiacritics(token);
  let body = plain;
  let chaoTone = "";
  let catTone = diacTone;

  // 1) Explicit Chao tone bars / superscripts (e.g. ta˥˥, ta⁵¹, ta³³)
  const mChao = body.match(/([˩˨˧˦˥¹²³⁴⁵]+)$/);
  if (mChao) {
    chaoTone = toChao(mChao[1]);
    body = body.slice(0, -mChao[1].length);
  } else {
    // 2) Explicit tone-point syntax with `:` or `@` (e.g. ta:5, ta:55, ta:35, tsit:32, peh:5)
    const mPoint = body.match(/[:@]([1-5]{1,3})$/);
    if (mPoint) {
      chaoTone = toChao(mPoint[1]);
      body = body.slice(0, -mPoint[0].length);
    } else {
      // 3) Multi-digit 5-level Chao sequence (e.g. ta55, ho51, kiam24, tsit32, peh55, a214)
      const mMulti = body.match(/([1-5]{2,3})$/);
      if (mMulti) {
        chaoTone = toChao(mMulti[1]);
        body = body.slice(0, -mMulti[1].length);
      } else {
        // 4) Single Tâi-lô category digit 1-9
        const mCat = body.match(/([1-9])$/);
        if (mCat) {
          catTone = mCat[1];
          body = body.slice(0, -1);
        }
      }
    }
  }

  let lower = body.toLowerCase();
  if (!lower) return chaoTone || token;

  // Explicit aspirated final stop (-ph / -th / -kh) if requested
  let aspiratedCoda = "";
  if (/(?:a|e|i|o|u)(p|t|k)h$/.test(lower)) {
    aspiratedCoda = lower.slice(-2, -1) + "ʰ";
    lower = lower.slice(0, -2);
  }

  // Nasalization (-nn before optional final -h)
  let nasal = supNasal;
  let glottalCoda = false;
  if (lower.endsWith("nnh")) {
    nasal = true;
    glottalCoda = true;
    lower = lower.slice(0, -3);
  } else if (lower.endsWith("nn") && lower.length > 2) {
    nasal = true;
    lower = lower.slice(0, -2);
  } else if (lower.endsWith("~")) {
    nasal = true;
    lower = lower.slice(0, -1);
  }

  // Initial extraction (skip for standalone syllabic m / ng / mh / ngh)
  let initIpa = "";
  let rhyme = lower;
  if (!/^(m|ng)h?$/.test(lower)) {
    for (const [k, ipa] of TAILO_INITIALS) {
      if (lower.startsWith(k) && lower.length > k.length) {
        const rest = lower.slice(k.length);
        if (/^[aeiou]|^(m|ng)h?$/.test(rest)) {
          initIpa = ipa;
          rhyme = rest;
          break;
        }
      }
    }
  }

  // Southern Min palatalization of sibilants before /i/ (ts/tsh/s/j → tɕ/tɕʰ/ɕ/dʑ)
  if (rhyme.startsWith("i")) {
    if (initIpa === "ts") initIpa = "tɕ";
    else if (initIpa === "tsʰ") initIpa = "tɕʰ";
    else if (initIpa === "s") initIpa = "ɕ";
    else if (initIpa === "dz") initIpa = "dʑ";
  }

  // Split coda (-ng, -m, -n, -p, -t, -k, -h, -q)
  let codaIpa = "";
  if (rhyme === "m") {
    rhyme = "m̩";
  } else if (rhyme === "mh") {
    rhyme = "m̩";
    codaIpa = "ʔ";
  } else if (rhyme === "ng") {
    rhyme = "ŋ̍";
  } else if (rhyme === "ngh") {
    rhyme = "ŋ̍";
    codaIpa = "ʔ";
  } else {
    if (rhyme.endsWith("ng")) {
      codaIpa = "ŋ";
      rhyme = rhyme.slice(0, -2);
    } else if (rhyme.endsWith("m")) {
      codaIpa = "m";
      rhyme = rhyme.slice(0, -1);
    } else if (rhyme.endsWith("n")) {
      codaIpa = "n";
      rhyme = rhyme.slice(0, -1);
    } else if (rhyme.endsWith("p")) {
      codaIpa = "p̚";
      rhyme = rhyme.slice(0, -1);
    } else if (rhyme.endsWith("t")) {
      codaIpa = "t̚";
      rhyme = rhyme.slice(0, -1);
    } else if (rhyme.endsWith("k")) {
      codaIpa = "k̚";
      rhyme = rhyme.slice(0, -1);
    } else if (rhyme.endsWith("h") || rhyme.endsWith("q")) {
      codaIpa = "ʔ";
      rhyme = rhyme.slice(0, -1);
    }
  }
  if (glottalCoda) codaIpa = "ʔ";
  if (aspiratedCoda) codaIpa = aspiratedCoda;

  // Map vowel nucleus (Tâi-lô / POJ conventions)
  let nuc = rhyme;
  if (nuc !== "m̩" && nuc !== "ŋ̍") {
    if (openO) nuc = nuc.replace(/o/g, "ɔ");
    nuc = nuc
      .replace(/oo/g, "ɔ")
      .replace(/oe/g, "ɤ")
      .replace(/er/g, "ɤ")
      .replace(/ir/g, "ɨ")
      // POJ 'oa'/'oe' medials
      .replace(/^oa/, "ua")
      .replace(/^oe/, "ue");
    // In Southern Min closed -ng/-k codas, 'o' is open-mid [ɔ] and 'i' is [i]
    if ((codaIpa === "ŋ" || codaIpa === "k̚") && nuc === "o") {
      nuc = "ɔ";
    }
    if (nasal) nuc = nasalizeIpa(nuc);
  }

  const isChecked = /(?:p̚|t̚|k̚|ʔ|pʰ|tʰ|kʰ)$/.test(codaIpa);
  let tone = chaoTone;
  if (!tone) {
    if (catTone && TAILO_CAT_TONES[catTone]) {
      tone = TAILO_CAT_TONES[catTone];
    } else if (isChecked) {
      tone = TAILO_CAT_TONES["4"]; // unmarked checked syllable in Tâi-lô = tone 4 (˧˨)
    } else if (body.length > 0 && !diacTone) {
      // Unmarked open syllable in Tâi-lô diacritic orthography = tone 1 (˥˥) only when diacritics exist elsewhere;
      // keep bare neutral if no tone was written at all.
      tone = "";
    }
  }

  return `${initIpa}${nuc}${codaIpa}${tone}`;
}

export function tailoToIpa(input: string): string {
  // Handle double-hyphen (`--` neutral tone separator) as space, single hyphen (`-`) as connected syllable boundary
  const cleaned = input.replace(/--/g, " ");
  return cleaned
    .split(/(\s+|[.,?!;|。，、？！；\n]+)/)
    .map((part) => {
      if (!part) return "";
      if (/^[\s.,?!;|。，、？！；\n]+$/.test(part)) return part;
      // Keep tone-point colons inside tokens like `ta:55-ke:55` while splitting hyphens into connected syllables
      if (part.includes("-")) {
        return part
          .split("-")
          .filter(Boolean)
          .map(convertTailoSyllable)
          .join(" ");
      }
      return convertTailoSyllable(part);
    })
    .join("")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Convert text from the active input mode into narrow Sinitic IPA. */
export function toNarrowIpa(text: string, mode: SiniticInputMode): string {
  if (mode === "jyutping") return jyutpingPlusPlusToIpa(text);
  if (mode === "tailo") return tailoToIpa(text);
  return text;
}

// ============================================================================
// Curated Sinitic Narrow-IPA & Romanization Presets
// ============================================================================

export interface SiniticPreset {
  id: string;
  label: string;
  mode: SiniticInputMode;
  text: string;
}

export const SINITIC_PRESETS: SiniticPreset[] = [
  {
    id: "vot-3way",
    label: "VOT: p pʰ b · t tʰ d · k kʰ g",
    mode: "ipa",
    text: "pa˥˥ pʰa˥˥ ba˥˥ | ta˥˥ tʰa˥˥ da˥˥ | ka˥˥ kʰa˥˥ ga˥˥",
  },
  {
    id: "checked-codas",
    label: "Coda: -p̚ -t̚ -k̚ -ʔ · -pʰ",
    mode: "ipa",
    text: "sɐp̚˥ pɑːt̚˧ lʊk̚˨ aʔ˧˨ | sapʰ˥",
  },
  {
    id: "southern-min-ipa",
    label: "Southern Min · IPA",
    mode: "ipa",
    text: "li˥˩ ho˥˩ bo˨˦? tɕiaʔ˥ pa˥˩ bue˧˧?",
  },
  {
    id: "southern-min-nasal",
    label: "Southern Min · Ṽ & m̩ ŋ̍",
    mode: "ipa",
    text: "sã˥˥ pĩ˥˥ tʰĩ˥˥ | m̩˧˧ ŋ̍˨˦ ᵐba˥˥ ᵑga˨˩",
  },
  {
    id: "hainan-min",
    label: "Hainan Min · ɓ ɗ",
    mode: "ipa",
    text: "ɓa˨˦ ɗa˨˩ ha˥˥ | ɓak̚˥ ɗit̚˧ ʔok̚˧",
  },
  {
    id: "leizhou-min",
    label: "Leizhou Min · ɓ ɗ -p̚ -t̚ -k̚",
    mode: "ipa",
    text: "ɓoi˧˥ ɗau˨˩ ki˨˦ | tɕiap̚˥ ɓat̚˧ lak̚˨",
  },
  {
    id: "cantonese-ipa",
    label: "Cantonese · IPA",
    mode: "ipa",
    text: "kʷɔːŋ˧˥ tɐu˥˥ waː˨˨ | sɵy˧˥ hœːŋ˥˥ ŋ̍˩˧ m̩˨˩",
  },
  {
    id: "jyutping-pp",
    label: "Jyutping++ · J++",
    mode: "jyutping",
    text: "gwong2 zau1 waa6, nei5 hou2 maa3? slaa1 njin4 bbaa1",
  },
  {
    id: "tailo-5level",
    label: "Tâi-lô · 5-level",
    mode: "tailo",
    text: "li51-ho51-bo24? tsiah:5 pa51 bue33? sann55-tsap32-peh:5",
  },
];

export const DEFAULT_SINITIC_IPA = SINITIC_PRESETS[2].text;
