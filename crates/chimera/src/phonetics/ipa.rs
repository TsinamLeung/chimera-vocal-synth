//! IPA string → segments (stress ˈ ˌ, length ː, tie bars, affricates, diphthongs, word gaps).

use super::Segment;
use super::inventory::{Manner, PhonemeDef, Voicing};
use serde::Deserialize;
use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;

const VOWEL_CHARS: &str = "iyɨʉɯuɪʏʊeøɘɵɤoəɛœɜɞʌɔæɐaɶɑɒɝɚɿʅᴀᴇʮʯ";
const MULTI: [&str; 14] = ["tʃ", "dʒ", "ts", "dz", "pf", "tɕ", "dʑ", "tʂ", "dʐ", "aɪ", "aʊ", "ɔɪ", "eɪ", "oʊ"];
const ALIASES: [(&str, &str); 13] = [
    ("t͡ʃ", "tʃ"), ("d͡ʒ", "dʒ"), ("t͡s", "ts"), ("d͡z", "dz"),
    ("t͡ɕ", "tɕ"), ("d͡ʑ", "dʑ"), ("t͡ʂ", "tʂ"), ("d͡ʐ", "dʐ"),
    ("ɡ", "g"), ("ʧ", "tʃ"), ("ʤ", "dʒ"), ("ʦ", "ts"), ("ʣ", "dz"),
];
const MORE_ALIASES: [(&str, &str); 4] = [("ʨ", "tɕ"), ("ʥ", "dʑ"), ("r̥", "r"), ("ɐ̯", "ɐ")];

/// combining marks read by the tokenizer
const NASALIZED: char = '\u{303}';
const BREATHY: char = '\u{324}';
const CREAKY: char = '\u{330}';
const UNRELEASED: char = '\u{31A}';
const DENTAL: char = '\u{32A}';
const ADVANCED: char = '\u{31F}';
const RETRACTED: char = '\u{320}';
const RAISED: char = '\u{31D}';
const LOWERED: char = '\u{31E}';
/// combining inverted breve below (non-syllabic, `aɪ̯`) and combining vertical line below/above
/// (syllabic, `m̩`, `ŋ̍`)
const NONSYLLABIC: char = '\u{32F}';
const SYLLABIC: char = '\u{329}';
const SYLLABIC_ABOVE: char = '\u{30D}';
/// NFC composes these vowels with their mark into one code point; the tokenizer reads them as the
/// vowel and the mark (those that don't compose, like ɛ̃, arrive as two)
const PRECOMPOSED: [(&str, &str); 7] = [("ã", "a\u{303}"), ("õ", "o\u{303}"), ("ẽ", "e\u{303}"), ("ĩ", "i\u{303}"), ("ũ", "u\u{303}"), ("ỹ", "y\u{303}"), ("ṳ", "u\u{324}")];

fn chao_level(ch: char) -> Option<u8> {
    match ch {
        '˩' | '¹' | '1' => Some(1),
        '˨' | '²' | '2' => Some(2),
        '˧' | '³' | '3' => Some(3),
        '˦' | '⁴' | '4' => Some(4),
        '˥' | '⁵' | '5' => Some(5),
        _ => None,
    }
}

fn known() -> &'static HashSet<&'static str> {
    static K: OnceLock<HashSet<&'static str>> = OnceLock::new();
    K.get_or_init(|| {
        let mut k: HashSet<&'static str> = super::inventory::consonant_symbols().iter().copied().collect();
        for (i, c) in VOWEL_CHARS.char_indices() {
            k.insert(&VOWEL_CHARS[i..i + c.len_utf8()]);
        }
        k.extend(MULTI);
        k
    })
}

/// Force the tables (the known-symbol set and the NFC data), so nothing initialises lazily later.
pub fn init() {
    known();
    nfc_tables();
}

pub fn tokenize_ipa(input: &str) -> Vec<Segment> {
    tokenize(input, &mut Gaps::default())
}

/// What `tokenize` leaves out of its input without a word.
#[derive(Default)]
struct Gaps {
    /// symbols it does not know
    unknown: Vec<String>,
    /// letters that carried a combining mark it does not model, and marks it reads written after a
    /// sound they do not apply to (shown with that sound)
    marked: Vec<String>,
}

fn add(list: &mut Vec<String>, item: String) {
    if !list.contains(&item) {
        list.push(item);
    }
}

/// A lone combining mark is shown on a dotted circle, so it is visible.
fn shown(s: &str) -> String {
    if s.chars().next().is_some_and(|c| ('\u{300}'..='\u{36F}').contains(&c)) { format!("\u{25CC}{s}") } else { s.to_string() }
}

impl Gaps {
    /// A mark the tokenizer reads, written after a sound it does not apply to (ʲ after a vowel, ʱ
    /// after a voiceless stop): reported with that sound, or alone when no sound precedes it.
    fn ignore(&mut self, after: Option<&Segment>, mark: char) {
        add(
            &mut self.marked,
            match after {
                Some(s) if s.ipa != "_" => format!("{}{mark}", s.ipa),
                _ => shown(&mark.to_string()),
            },
        );
    }
}

/// What the engine will not say as written in a piece of IPA text (see [`skipped_ipa`]).
#[derive(Clone, Debug, Default, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SkippedIpa {
    /// symbols the tokenizer does not know (a click, a capital, a typo): dropped
    pub unknown: Vec<String>,
    /// symbols the tokenizer knows and the planner has no sound for (a vowel letter without a
    /// calibrated vowel): dropped
    pub no_sound: Vec<String>,
    /// letters written with a mark the engine does not model, or a mark it reads written where it
    /// cannot apply (`ʲ` after a vowel, `ʱ` after a voiceless stop), shown with the letter
    pub ignored_marks: Vec<String>,
}

impl SkippedIpa {
    pub fn is_empty(&self) -> bool {
        self.unknown.is_empty() && self.no_sound.is_empty() && self.ignored_marks.is_empty()
    }

    /// One line per kind that is not empty, ready to print after `warning: `. The labels are the
    /// ones the Speak notice shows (`Not said`, `No sound yet`, `Mark ignored`).
    pub fn warnings(&self) -> Vec<String> {
        let mut out = Vec::new();
        let mut line = |what: &str, items: &[String]| {
            if !items.is_empty() {
                out.push(format!("{what}: {}", items.join(" ")));
            }
        };
        line("not said", &self.unknown);
        line("no sound yet", &self.no_sound);
        line("mark ignored", &self.ignored_marks);
        out
    }
}

/// Whether the planner has a sound for a symbol `tokenize_ipa` can emit: a calibrated vowel for
/// some body, a diphthong made of them, or a consonant in the inventory.
fn has_sound(sym: &str) -> bool {
    use crate::anatomy::human::BodyMix;
    [BodyMix::MALE, BodyMix::FEMALE, BodyMix::CHILD].into_iter().any(|b| super::planner::is_vowel(sym, b)) || consonant(sym).is_some()
}

pub fn skipped_ipa(input: &str) -> SkippedIpa {
    let mut g = Gaps::default();
    let mut no_sound = Vec::new();
    for seg in tokenize(input, &mut g) {
        if seg.ipa != "_" && !has_sound(&seg.ipa) {
            add(&mut no_sound, seg.ipa);
        }
    }
    SkippedIpa { unknown: g.unknown, no_sound, ignored_marks: g.marked }
}

/// Every symbol `tokenize_ipa` can emit: the inventory's consonants, the vowel letters and the
/// multi-letter affricates and diphthongs. Not every one has a sound (see [`skipped_ipa`]).
pub fn known_ipa_symbols() -> Vec<&'static str> {
    let mut v: Vec<&'static str> = known().iter().copied().collect();
    v.sort_unstable();
    v
}

/// Attach a 5-level Chao tone contour to the current syllable's nucleus (first vowel in the
/// syllable since the last boundary/tone, or a syllabic/coda nasal when the syllable has no vowel).
fn attach_tone(out: &mut [Segment], levels: Vec<u8>) {
    if out.is_empty() || levels.is_empty() {
        return;
    }
    // find the start of the current syllable
    let mut start = out.len();
    while start > 0 {
        let prev = &out[start - 1];
        if start < out.len() && (prev.word_end == Some(true) || prev.ipa == "_" || prev.tone.is_some()) {
            break;
        }
        start -= 1;
    }
    // prefer the first vowel in the syllable; otherwise a syllabic/nasal consonant (m̩ n̩ ŋ̍)
    let vowel_idx = (start..out.len()).find(|&k| is_vowel_token(&out[k].ipa));
    if let Some(k) = vowel_idx {
        out[k].tone = Some(levels);
    } else if let Some(k) = (start..out.len()).rev().find(|&k| {
        out[k].syllabic == Some(true)
            || consonant(&out[k].ipa).is_some_and(|c| matches!(c.manner, Manner::Nasal | Manner::Lateral))
    }) {
        out[k].syllabic = Some(true);
        out[k].tone = Some(levels);
    }
    if let Some(last) = out.last_mut() {
        last.word_end = Some(true);
    }
}

fn tokenize(input: &str, gaps: &mut Gaps) -> Vec<Segment> {
    let mut s = nfc(input);
    for (a, b) in ALIASES {
        s = s.replace(a, b);
    }
    for (a, b) in MORE_ALIASES {
        s = s.replace(a, b);
    }
    for (a, b) in PRECOMPOSED {
        s = s.replace(a, b);
    }
    s = s.replace(['\u{35C}', '\u{361}'], ""); // tie bars
    let s: Vec<char> = s.chars().collect();
    let mut out: Vec<Segment> = Vec::new();
    let mut stress = 0u8;
    let mut pending_prenasal = false;
    let mut i = 0;
    let known = known();
    while i < s.len() {
        let ch = s[i];
        if ch == 'ˈ' || ch == '\'' {
            stress = 1;
            i += 1;
            continue;
        }
        if ch == 'ˌ' {
            stress = 2;
            i += 1;
            continue;
        }
        if ch == ' ' || ch == '.' || ch == '|' || ch == ',' || ch == '-' || ch == '‿' {
            if let Some(last) = out.last_mut() {
                last.word_end = Some(true);
            }
            if ch == ',' || ch == '|' {
                out.push(Segment { ipa: "_".into(), dur: Some(0.16), ..Default::default() });
            }
            i += 1;
            continue;
        }
        // Chao 5-level tone letters (˥ ˦ ˧ ˨ ˩), superscripts (⁵⁴³²¹) or inline digits (1-5)
        if chao_level(ch).is_some() {
            let mut levels = Vec::new();
            while i < s.len() {
                if let Some(lv) = chao_level(s[i]) {
                    levels.push(lv);
                    i += 1;
                } else {
                    break;
                }
            }
            attach_tone(&mut out, levels);
            continue;
        }
        // prenasalized onset prefixes (ᵐb, ⁿd, ᵑg)
        if matches!(ch, 'ᵐ' | 'ⁿ' | 'ᵑ') {
            pending_prenasal = true;
            i += 1;
            continue;
        }
        // aspiration marks: ʰ aspirated, ˭ unaspirated (the front end's call; see Segment::aspirated)
        if ch == 'ʰ' || ch == '˭' {
            if let Some(last) = out.last_mut() {
                last.aspirated = Some(ch == 'ʰ');
                if ch == 'ʰ' {
                    last.unreleased = None;
                }
            }
            i += 1;
            continue;
        }
        // secondary labialization (ʷ, e.g. Cantonese kʷ kʷʰ gʷ ŋʷ)
        if ch == 'ʷ' {
            match out.last_mut().filter(|l| consonant(&l.ipa).is_some()) {
                Some(last) => last.labialized = Some(true),
                None => gaps.ignore(out.last(), ch),
            }
            i += 1;
            continue;
        }
        // palatalization, on a consonant made with a mouth gesture (not a glottal one)
        if ch == 'ʲ' {
            match out.last_mut().filter(|l| consonant(&l.ipa).is_some_and(|c| c.manner != Manner::Glottal)) {
                Some(last) => last.palatalized = Some(true),
                None => gaps.ignore(out.last(), ch),
            }
            i += 1;
            continue;
        }
        // a breathy-voiced release, on a voiced stop or affricate (Hindi bʱ dʱ gʱ)
        if ch == 'ʱ' {
            match out.last_mut().filter(|l| consonant(&l.ipa).is_some_and(|c| c.voicing == Voicing::Voiced && matches!(c.manner, Manner::Stop | Manner::Affricate))) {
                Some(last) => last.breathy = Some(true),
                None => gaps.ignore(out.last(), ch),
            }
            i += 1;
            continue;
        }
        // glottalized / creaky modifier (ˀ)
        if ch == 'ˀ' {
            if let Some(last) = out.last_mut() {
                last.creaky = Some(true);
            }
            i += 1;
            continue;
        }
        // no audible release after a modifier or length mark (t̪̚)
        if ch == UNRELEASED {
            if let Some(last) = out.last_mut().filter(|l| consonant(&l.ipa).is_some_and(|c| c.manner == Manner::Stop)) {
                last.unreleased = Some(true);
                last.aspirated = Some(false);
            } else {
                gaps.ignore(out.last(), ch);
            }
            i += 1;
            continue;
        }
        // a vowel mark after the length mark instead of the vowel (ɛː̃)
        if (ch == NASALIZED || ch == BREATHY || ch == CREAKY) && i > 0 && (s[i - 1] == 'ː' || s[i - 1] == ':' || s[i - 1] == 'ˑ') {
            match out.last_mut().filter(|l| is_vowel_token(&l.ipa)) {
                Some(last) if ch == NASALIZED => last.nasalized = Some(true),
                Some(last) if ch == BREATHY => last.breathy = Some(true),
                Some(last) => last.creaky = Some(true),
                None => gaps.ignore(out.last(), ch),
            }
            i += 1;
            continue;
        }
        if ch == 'ː' || ch == ':' || ch == 'ˑ' {
            if let Some(last) = out.last_mut() {
                let factor = if ch == 'ˑ' { 1.3 } else { 1.7 };
                if last.dur.is_some() {
                    last.dur = last.dur.map(|d| d * factor);
                } else {
                    last.length = Some(last.length.unwrap_or(1.0) * factor);
                }
            }
            i += 1;
            continue;
        }
        // a syllabic or non-syllabic mark with no sound before it to sit on
        if ch == NONSYLLABIC || ch == SYLLABIC || ch == SYLLABIC_ABOVE {
            i += 1;
            continue;
        }
        let mut tok = String::new();
        for m in MULTI {
            if starts_with_at(&s, i, m) {
                tok = m.to_string();
            }
        }
        if tok.is_empty() {
            tok = ch.to_string();
        }
        i += tok.chars().count();
        // combining diacritics
        let marks_from = i;
        let (mut nasalized, mut breathy, mut creaky, mut unreleased, mut syllabic, mut dental) = (false, false, false, false, false, false);
        let (mut front_shift, mut height_shift) = (0.0f64, 0.0f64);
        while i < s.len() && ('\u{300}'..='\u{36F}').contains(&s[i]) {
            match s[i] {
                NASALIZED => nasalized = true,
                BREATHY => breathy = true,
                CREAKY => creaky = true,
                UNRELEASED => unreleased = true,
                SYLLABIC | SYLLABIC_ABOVE => syllabic = true,
                DENTAL => dental = true,
                ADVANCED => front_shift += 0.25,
                RETRACTED => front_shift -= 0.25,
                RAISED => height_shift += 0.25,
                LOWERED => height_shift -= 0.25,
                _ => {}
            }
            i += 1;
        }
        // dental stops t̪ and d̪ have dedicated inventory entries
        if dental && (tok == "t" || tok == "d") {
            tok.push(DENTAL);
        }
        if !known.contains(tok.as_str()) {
            // whitespace and the delimiters IPA is written between (/phonemic/, [phonetic]) are structure
            if !tok.chars().all(|c| c.is_whitespace() || matches!(c, '/' | '[' | ']' | '(' | ')')) {
                add(&mut gaps.unknown, shown(&tok));
            }
            pending_prenasal = false;
            continue;
        }
        let is_v = is_vowel_token(&tok);
        let is_stop = consonant(&tok).is_some_and(|c| c.manner == Manner::Stop);
        let is_nasal_or_lat = consonant(&tok).is_some_and(|c| matches!(c.manner, Manner::Nasal | Manner::Lateral));
        let is_coronal = consonant(&tok).is_some_and(|c| matches!(c.place, "alveolar" | "dental"));
        let unread: String = s[marks_from..i]
            .iter()
            .copied()
            .filter(|c| {
                let handled = (is_v && matches!(*c, NASALIZED | BREATHY | CREAKY | ADVANCED | RETRACTED | RAISED | LOWERED))
                    || (is_stop && *c == UNRELEASED)
                    || (is_coronal && *c == DENTAL)
                    || matches!(*c, NONSYLLABIC | SYLLABIC | SYLLABIC_ABOVE);
                !handled
            })
            .collect();
        if !unread.is_empty() {
            add(&mut gaps.marked, format!("{tok}{unread}"));
        }
        let prenasal = pending_prenasal && consonant(&tok).is_some_and(|c| c.voicing == Voicing::Voiced && matches!(c.manner, Manner::Stop | Manner::Affricate));
        pending_prenasal = false;
        out.push(Segment {
            ipa: tok,
            stress: Some(if is_v { stress } else { 0 }),
            aspirated: (is_stop && unreleased).then_some(false),
            nasalized: (is_v && nasalized).then_some(true),
            breathy: (is_v && breathy).then_some(true),
            creaky: (is_v && creaky).then_some(true),
            unreleased: (is_stop && unreleased).then_some(true),
            syllabic: (is_nasal_or_lat && syllabic).then_some(true),
            prenasal: prenasal.then_some(true),
            front_shift: (is_v && front_shift != 0.0).then_some(front_shift),
            height_shift: (is_v && height_shift != 0.0).then_some(height_shift),
            ..Default::default()
        });
        if is_v {
            stress = 0;
        }
    }
    out
}

fn consonant(ipa: &str) -> Option<&'static PhonemeDef> {
    super::inventory::consonants().iter().find(|c| c.ipa == ipa)
}

fn is_vowel_token(tok: &str) -> bool {
    tok.chars().next().is_some_and(|c| VOWEL_CHARS.contains(c)) && !super::inventory::consonant_symbols().contains(&tok)
}

fn starts_with_at(s: &[char], i: usize, m: &str) -> bool {
    m.chars().enumerate().all(|(k, c)| s.get(i + k) == Some(&c))
}

// ---------------------------------------------------------------- NFC
// `String.prototype.normalize("NFC")` without a Unicode crate: canonical decomposition of the code
// points NFC rewrites on their own, canonical ordering, canonical composition. The tables
// (`tools/gen-ipa-nfc.ts`, from the JS engine's ICU) hold every combining class but only the
// compositions whose first character the tokenizer can emit; any other starter is dropped by the
// tokenizer whether it composes or not, so the tokens come out as the TypeScript engine's did.

#[derive(Deserialize)]
struct NfcData {
    ccc: Vec<(u32, u32, u8)>,
    decomp: Vec<(u32, Vec<u32>)>,
    comp: Vec<(u32, u32, u32)>,
}

struct NfcTables {
    /// (first, last, rank) ranges, sorted
    ccc: Vec<(u32, u32, u8)>,
    decomp: HashMap<char, Vec<char>>,
    comp: HashMap<(char, char), char>,
}

fn nfc_tables() -> &'static NfcTables {
    static T: OnceLock<NfcTables> = OnceLock::new();
    T.get_or_init(|| {
        let d: NfcData = serde_json::from_str(include_str!("ipaNfc.generated.json")).expect("ipaNfc.generated.json");
        let ch = |u: u32| char::from_u32(u).expect("code point");
        NfcTables {
            ccc: d.ccc,
            decomp: d.decomp.into_iter().map(|(c, v)| (ch(c), v.into_iter().map(ch).collect())).collect(),
            comp: d.comp.into_iter().map(|(a, b, c)| ((ch(a), ch(b)), ch(c))).collect(),
        }
    })
}

impl NfcTables {
    /// canonical-ordering rank (0 for a starter)
    fn rank(&self, c: char) -> u8 {
        let u = c as u32;
        match self.ccc.binary_search_by(|&(a, b, _)| if b < u { std::cmp::Ordering::Less } else if a > u { std::cmp::Ordering::Greater } else { std::cmp::Ordering::Equal }) {
            Ok(k) => self.ccc[k].2,
            Err(_) => 0,
        }
    }
}

fn nfc(input: &str) -> String {
    let t = nfc_tables();
    let mut cps: Vec<char> = Vec::with_capacity(input.len());
    for c in input.chars() {
        match t.decomp.get(&c) {
            Some(d) => cps.extend(d),
            None => cps.push(c),
        }
    }
    // canonical ordering: each run of non-starters, stably by class
    let mut i = 0;
    while i < cps.len() {
        if t.rank(cps[i]) == 0 {
            i += 1;
            continue;
        }
        let start = i;
        while i < cps.len() && t.rank(cps[i]) != 0 {
            i += 1;
        }
        cps[start..i].sort_by_key(|&c| t.rank(c));
    }
    // canonical composition
    let mut out: Vec<char> = Vec::with_capacity(cps.len());
    let mut starter: Option<usize> = None;
    let mut last: Option<u8> = None;
    for c in cps {
        let r = t.rank(c);
        if let Some(si) = starter
            && last.is_none_or(|l| l < r)
            && let Some(&composed) = t.comp.get(&(out[si], c))
        {
            out[si] = composed;
            continue;
        }
        if r == 0 {
            starter = Some(out.len());
            last = None;
        } else {
            last = Some(r);
        }
        out.push(c);
    }
    out.into_iter().collect()
}
