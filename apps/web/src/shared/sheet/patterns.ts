// patterns.ts — how numbers, dice and names look when they're printed.
export const MINUS = /[–−]/g;
export const ALONE = /^\s*\(?([+\-–−]\s?\d{1,2})(?![\d.,%/])\)?\s*(?:\([^()]{1,24}\))?[^\p{L}\p{N}+\-–−]*$/u;
/** Count, sides, and what's added to them. */
export const DICE = /(?<![\p{L}\d])\d{1,2}d\d{1,3}(?:\s?[+\-–−]\s?\d{1,3}(?!\d*d|\d))?(?![\p{L}\d])/giu;
export const SIGNED = /(?<![\p{L}\d.])[+\-–−]\d{1,2}(?![\d.%]|\s?d\d|st|nd|rd|th|-)/gu;
export const BRACKETS = /[[({][^\])}]*[\])}]/g;
/** A score with what it gives: "14 (+2)", "10 (0)". */
export const SCORED = /^\s*\d{1,2}\s*\(([+\-–−]\d{1,2}|0)\)\s*$/;
/** With its word in front: "Perception +7 (expert)", "STR 14 (+2)". */
export const INLINE = /^\s*(\p{L}[\p{L}\s.'’()/-]{1,34}?)[:\s]+(?:\d{1,2}\s*\()?([+\-–−]\d{1,2})\)?\s*(?:\([^()]{1,24}\))?[^\p{L}\p{N}+\-–−]*$/u;
/** They say what kind of number it is, not whose. */
export const KIND = /^(modifiers?|mod|total|scores?|bonus|base|value|modificador(es)?|valor)$/i;

export const number = (s: string) => Number(s.replace(MINUS, "-").replace(/\s/g, ""));
export const tidy = (s: string) => s.replace(/\s+/g, " ").replace(/\( /g, "(").replace(/^[^\p{L}\p{N}+(]+|[^\p{L}\p{N})+!]+$/gu, "").trim();
export const isWords = (s: string) => /\p{L}{2}/u.test(s);
/** Short enough to name something, and not a sentence. */
export const names = (s: string) => isWords(s) && s.length <= 44 && s.split(" ").length <= 6 && !/[.;:!?]\s/.test(s.replace(BRACKETS, "")) && !/[.;,]$/.test(s.trim())
  && !(/^\p{Ll}/u.test(s) && s.split(" ").length >= 5);

/** It says what the number is for, behind it ("+5 to hit") or in front of it ("Melee Attack: +5"). */
export const TO_HIT = /^\s*(?:to\s+hit|para\s+(?:acertar|atingir|impactar|golpear)|al\s+(?:ataque|impactar)|pour\s+toucher|au\s+toucher|zum\s+treffen|per\s+colpire)(?!\p{L})/iu;
export const ATTACK = /(?:^|[^\p{L}])(?:attacks?|ataques?|attaques?|angriffe?|attacc[oh]i?)(?:\s+roll)?\s*(:?)\s*$/iu;
/** Where an entry of a list ends. */
export const ENTRY_END = /^[*†‡§^°]*\s*(?:\([^()]{1,24}\)[*†‡]*)?[ \t]*(?:[,;]|\.(?=\s|$)|\n(?=\s*\p{Lu})|$)/u;

export const INITIATIVE = /^(init|initiative?|iniciativa|iniziativa|initiativ)\b/i;
