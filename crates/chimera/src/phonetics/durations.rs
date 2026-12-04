//! Segment durations by the Klatt (1979) / MITalk rules (Allen, Hunnicutt & Klatt 1987, ch. 9):
//!   DUR = MIN + (INH − MIN) · PRCNT
//! with PRCNT the product of context factors: phrase-final lengthening, non-final shortening,
//! non-word-final and polysyllabic shortening, unstressed shortening (MIN halved), the vowel
//! length cue of the following consonant (bat/bad), cluster shortening, and aspiration. A vowel and
//! the /ɹ/ after it in its syllable share the span Klatt gives the nucleus.
//! Inherent / minimum durations (ms) per phoneme follow Klatt's table.

use super::Segment;
use super::inventory::Manner;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// Floor (ms) for an English unstressed vowel between a voiceless stop or affricate and
/// the next stop or affricate. The release and early closure both cut into the nucleus.
const BETWEEN_STOPS_MIN_MS: f64 = 100.0;

/// Klatt's inherent / minimum durations (ms).
fn table(ipa: &str) -> Option<(f64, f64)> {
    Some(match ipa {
        // vowels
        "i" => (155.0, 55.0),
        "ɪ" => (135.0, 40.0),
        "e" => (190.0, 70.0),
        "eɪ" => (190.0, 70.0),
        "ɛ" => (150.0, 70.0),
        "æ" => (230.0, 80.0),
        // Finnish open front ä (vowel_data.rs): as long as æ
        "æ̞" => (230.0, 80.0),
        "a" => (230.0, 80.0),
        "ɑ" | "ɑ̠" => (240.0, 100.0),
        "ɒ" => (240.0, 100.0),
        "ɔ" => (240.0, 100.0),
        "o" => (220.0, 80.0),
        "oʊ" => (220.0, 80.0),
        "ʊ" => (160.0, 60.0),
        // Mandarin's ʊ and ao (vowel_data.rs): as long as ʊ and aʊ
        "ʊ̠" => (160.0, 60.0),
        "aʊ̠" => (240.0, 100.0),
        "u" => (210.0, 70.0),
        // Mandarin's back u and Finnish's close back u (vowel_data.rs): as long as u
        "u̠" | "u̝" => (210.0, 70.0),
        "ʌ" => (140.0, 60.0),
        "ə" => (120.0, 60.0),
        "ɚ" => (180.0, 80.0),
        "ɝ" => (180.0, 80.0),
        "aɪ" => (250.0, 150.0),
        "aʊ" => (240.0, 100.0),
        "ɔɪ" => (280.0, 150.0),
        "ɨ" => (110.0, 40.0),
        // Turkish vowels outside Klatt's table, by their nearest English kin: /y/ high like /i/,
        // /ø/ mid like /e/, /ɯ/ high and short like /ɪ/ (without them they fell back to 80 ms
        // inherent, and an unstressed /ɯ/ inside a word lasted ~40 ms)
        "y" => (155.0, 55.0),
        "ø" => (190.0, 70.0),
        "ɯ" => (135.0, 40.0),
        // Sinitic / narrow IPA vowels
        "ɐ" => (135.0, 55.0),
        "œ" => (185.0, 70.0),
        "ɤ" => (185.0, 70.0),
        "ɵ" => (160.0, 65.0),
        "ʏ" => (135.0, 45.0),
        "ʉ" => (170.0, 60.0),
        "ɘ" => (145.0, 55.0),
        "ɜ" => (160.0, 65.0),
        "ɞ" => (165.0, 65.0),
        "ɶ" => (220.0, 80.0),
        "ᴀ" => (230.0, 80.0),
        "ᴇ" => (170.0, 65.0),
        "ɿ" | "ʅ" | "ʮ" | "ʯ" => (165.0, 65.0),
        // Finnish diphthongs (shared duration before `plan_timed` splits them 55/45 in speech)
        "ie" | "ʊɔ" | "yœ" | "ɑ̠i" | "ɑ̠u̝" | "oi" | "ou̝" | "æ̞i" | "œi" | "u̝i" | "yi" | "æ̞y" | "œy" | "eu̝" | "iu̝" | "ey" | "iy" => (230.0, 120.0),
        // consonants
        "p" => (85.0, 50.0),
        "t" | "t̪" => (75.0, 50.0),
        "k" => (80.0, 60.0),
        "b" | "ɓ" => (85.0, 60.0),
        "d" | "d̪" | "ɗ" => (75.0, 50.0),
        "ʄ" => (80.0, 55.0),
        "g" | "ɠ" => (80.0, 60.0),
        "ʔ" => (45.0, 30.0),
        // not Klatt's 70/50 and 50/30, which can't hold a closure and its frication (his /t/ alone is 75):
        // the TSP speakers' phones, /tʃ/ 125-140 ms and /dʒ/ 100-110, with Klatt's ratios of minimum to inherent
        "tʃ" => (125.0, 88.0),
        "dʒ" => (100.0, 60.0),
        "ts" | "tɕ" | "tʂ" => (120.0, 82.0),
        "dz" | "dʑ" | "dʐ" => (95.0, 58.0),
        "f" => (100.0, 80.0),
        "v" => (60.0, 40.0),
        "θ" => (90.0, 60.0),
        "ð" => (50.0, 30.0),
        "s" | "ɕ" | "ʂ" | "x" => (105.0, 65.0),
        "z" | "ʑ" | "ʐ" | "ɣ" => (75.0, 40.0),
        "ʃ" => (105.0, 80.0),
        "ʒ" => (70.0, 40.0),
        "h" => (80.0, 20.0),
        "m" => (70.0, 60.0),
        "n" | "ȵ" => (65.0, 50.0),
        "ŋ" => (95.0, 45.0),
        "l" => (80.0, 40.0),
        "l̪" => (80.0, 45.0),
        "ɫ" => (80.0, 40.0),
        "ɹ" => (80.0, 30.0),
        "w" => (80.0, 60.0),
        "j" => (80.0, 40.0),
        "ɾ" => (20.0, 20.0),
        _ => return None,
    })
}

/// The least left of a vowel in a vowel + /ɹ/ nucleus (s): Klatt's shortest vowel minimum, /ɪ/'s.
const NUCLEUS_VOWEL_MIN: f64 = 0.04;

/// Klatt's inherent and minimum duration (ms) of a phoneme, if the table has it.
pub fn inherent_ms(ipa: &str) -> Option<(f64, f64)> {
    table(ipa)
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SegInfo {
    pub vowel: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub manner: Option<Manner>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub voiced: Option<bool>,
    /// fallback inherent duration (s) for phonemes outside the table
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub dur: Option<f64>,
}

/// Durations (s) for one phrase of segments (explicit `dur` values are kept).
pub fn klatt_durations(segs: &[Segment], info: impl Fn(&Segment) -> SegInfo) -> Vec<f64> {
    speech_durations(segs, info, false, false)
}

pub(super) fn speech_durations(segs: &[Segment], info: impl Fn(&Segment) -> SegInfo, english_speech: bool, sinitic_ipa: bool) -> Vec<f64> {
    let n = segs.len();
    let inf: Vec<SegInfo> = segs.iter().map(info).collect();
    // words: index ranges split after wordEnd
    let mut word = vec![0usize; n];
    let mut word_start: Vec<usize> = Vec::new();
    for i in 0..n {
        if i == 0 || segs[i - 1].word_end == Some(true) {
            word_start.push(i);
        }
        word[i] = word_start.len() - 1;
    }
    let mut vowels_in_word: BTreeMap<usize, usize> = BTreeMap::new();
    for i in 0..n {
        if inf[i].vowel || segs[i].syllabic == Some(true) {
            *vowels_in_word.entry(word[i]).or_insert(0) += 1;
        }
    }
    let mut last_vowel: isize = -1;
    for i in 0..n {
        if inf[i].vowel || segs[i].syllabic == Some(true) {
            last_vowel = i as isize;
        }
    }

    let mut durs: Vec<f64> = segs
        .iter()
        .enumerate()
        .map(|(i, s)| {
            if let Some(d) = s.dur {
                return d;
            }
            if sinitic_ipa {
                let final_syl = i as isize == last_vowel || (last_vowel >= 0 && word[i] == word[last_vowel as usize]);
                // Syllabic nasals/laterals (m̩ n̩ ŋ̍) act as full tone-bearing syllable nuclei.
                if s.syllabic == Some(true) {
                    let (inh, min) = (190.0, 115.0);
                    let p = if final_syl { 1.15 } else { 0.92 };
                    return (min + (inh - min) * p) / 1000.0;
                }
                let fallback = inf[i].dur.unwrap_or(0.08);
                let (inh0, min0) = table(&s.ipa).unwrap_or((1000.0 * fallback, 600.0 * fallback));
                if inf[i].vowel {
                    let prev_same_v = i > 0 && word[i - 1] == word[i] && inf[i - 1].vowel;
                    let next_same_v = i + 1 < n && word[i + 1] == word[i] && inf[i + 1].vowel;
                    // Medial high glide (i/u/y before another vowel in the same syllable)
                    if !prev_same_v && next_same_v && matches!(s.ipa.as_str(), "i" | "u" | "y" | "ɪ" | "ʊ") && s.length.is_none() {
                        return 0.068;
                    }
                    let (inh, mut min) = (inh0, min0);
                    let mut p = if final_syl { 1.12 } else { 0.88 };
                    if prev_same_v && !next_same_v {
                        // Falling diphthong offglide
                        p *= 0.58;
                        min *= 0.85;
                    } else if next_same_v && s.length.is_none() {
                        // Main vowel before an offglide
                        p *= 0.78;
                    }
                    // Following coda consonant in the same syllable
                    let nx = if i + 1 < n && word[i + 1] == word[i] && !inf[i + 1].vowel { Some((&segs[i + 1], inf[i + 1])) } else { None };
                    if let Some((nx_s, nx_i)) = nx {
                        let is_checked = nx_s.unreleased == Some(true)
                            || (nx_s.aspirated != Some(true)
                                && (nx_i.manner == Some(Manner::Stop) && nx_i.voiced != Some(true)
                                    || nx_s.ipa == "ʔ"));
                        if is_checked {
                            // Checked-tone (入聲) nucleus shortening; explicit `ː` length still expands after.
                            p *= 0.56;
                            min *= 0.80;
                        } else if nx_i.manner == Some(Manner::Nasal) {
                            p *= 0.80;
                        }
                    }
                    let d = (min + (inh - min) * p).max(65.0);
                    return d / 1000.0;
                }
                // Consonants in Sinitic IPA mode
                let prev_same_v = i > 0 && word[i - 1] == word[i] && inf[i - 1].vowel;
                let next_same_v = i + 1 < n && word[i + 1] == word[i] && inf[i + 1].vowel;
                let is_coda_stop = s.unreleased == Some(true)
                    || (inf[i].manner == Some(Manner::Stop)
                        && inf[i].voiced != Some(true)
                        && s.aspirated != Some(true)
                        && prev_same_v
                        && !next_same_v);
                if is_coda_stop {
                    return 0.075;
                }
                if inf[i].manner == Some(Manner::Nasal) && prev_same_v && !next_same_v {
                    // Coda nasal (-m -n -ŋ) carries the trailing half of the syllable's tone contour
                    return if final_syl { 0.105 } else { 0.085 };
                }
                return (min0 + (inh0 - min0) * 0.90) / 1000.0;
            }
            let fallback = inf[i].dur.unwrap_or(0.08);
            let (inh0, min0) = table(&s.ipa).unwrap_or((1000.0 * fallback, 600.0 * fallback));
            let (inh, mut min, mut p) = (inh0, min0, 1.0f64);
            if inf[i].vowel {
                let stress = s.stress.unwrap_or(0);
                let final_syl = i as isize == last_vowel;
                let mut word_final_syl = true;
                let mut k = i + 1;
                while k < n && word[k] == word[i] {
                    if inf[k].vowel {
                        word_final_syl = false;
                    }
                    k += 1;
                }
                if final_syl {
                    p *= 1.4; // clause-final lengthening
                } else {
                    p *= 0.6; // non-phrase-final shortening
                }
                if !word_final_syl {
                    p *= 0.85; // non-word-final shortening
                }
                if vowels_in_word.get(&word[i]).copied().unwrap_or(1) > 1 {
                    p *= 0.8; // polysyllabic shortening
                }
                if stress == 0 {
                    min *= 0.5; // unstressed: minimum halved, shortened
                    p *= 0.7;
                }
                // the following consonant (same word): voiced fricatives lengthen, voiceless stops shorten
                let nx = if i + 1 < n && word[i + 1] == word[i] && !inf[i + 1].vowel { Some(inf[i + 1]) } else { None };
                if let Some(nx) = nx {
                    let voiced = nx.voiced == Some(true);
                    let mut f = 1.0;
                    if nx.manner == Some(Manner::Fricative) {
                        f = if voiced { 1.6 } else { 1.0 };
                    } else if nx.manner == Some(Manner::Stop) || nx.manner == Some(Manner::Affricate) {
                        f = if voiced { 1.2 } else { 0.7 };
                    } else if nx.manner == Some(Manner::Nasal) {
                        f = 0.85;
                    }
                    p *= if final_syl { f } else { 0.7 + 0.3 * f };
                }
                // vowel next to vowel
                if i + 1 < n && inf[i + 1].vowel {
                    p *= 1.2;
                }
                if i > 0 && inf[i - 1].vowel {
                    p *= 0.7;
                }
                let mut d = min + (inh - min) * p;
                // aspiration after a voiceless stop eats into a stressed vowel's onset: give it back
                let pv = if i > 0 { Some(inf[i - 1]) } else { None };
                if stress > 0 && pv.is_some_and(|pv| pv.manner == Some(Manner::Stop) && pv.voiced != Some(true)) {
                    d += 20.0;
                }
                // Leave a short English nucleus room to voice between the preceding release
                // and the early closure of the next stop.
                if english_speech && stress == 0
                    && pv.is_some_and(|pv| matches!(pv.manner, Some(Manner::Stop | Manner::Affricate)) && pv.voiced != Some(true))
                    && inf.get(i + 1).is_some_and(|nx| matches!(nx.manner, Some(Manner::Stop | Manner::Affricate)))
                {
                    d = d.max(BETWEEN_STOPS_MIN_MS);
                }
                return d / 1000.0;
            }
            // consonants
            let word_initial = i == word_start[word[i]];
            if i as isize > last_vowel && matches!(inf[i].manner, Some(Manner::Nasal | Manner::Lateral | Manner::Approximant)) {
                p *= 1.4;
            }
            if !word_initial {
                p *= 0.85;
            }
            let prev_c = i > 0 && !inf[i - 1].vowel;
            let next_c = i + 1 < n && !inf[i + 1].vowel;
            if prev_c && next_c {
                p *= 0.5;
            } else if prev_c || next_c {
                p *= 0.7;
            }
            (min + (inh - min) * p) / 1000.0
        })
        .collect();
    // Klatt transcribes a vowel and its /ɹ/ as one nucleus (/AR/ "bar", /OR/ "boar"...), where the
    // G2P gives two segments: without this the pair gets the vowel's whole span and the /ɹ/'s on top
    if !sinitic_ipa {
        for i in 0..n.saturating_sub(1) {
            // (a vowel in the next word doesn't make it an onset: "car is" has "car"'s nucleus)
            let coda = i + 2 >= n || word[i + 2] != word[i + 1] || !inf[i + 2].vowel;
            if inf[i].vowel && segs[i + 1].ipa == "ɹ" && word[i + 1] == word[i] && coda && segs[i].dur.is_none() && segs[i + 1].dur.is_none() {
                durs[i] = (durs[i] - durs[i + 1]).max(NUCLEUS_VOWEL_MIN);
            }
        }
    }
    // a long sound: the rules' duration, so many times over
    for (d, s) in durs.iter_mut().zip(segs) {
        if let (None, Some(k)) = (s.dur, s.length) {
            *d *= k;
        }
    }
    durs
}

