/*
 * The words the project uses, as checks. The glossary in README.md says what each thing is called; this says what must not appear in
 * a sentence a person reads, and which phrases about how things used to be may not appear anywhere.
 */

/** A phrase that is fine in a sentence: an Anki card, a Recognition card, a Production card. */
const ANKI_CARD = /\b(?:Anki|Recognition|Production)(?:'s)?(?: and (?:Recognition|Production))? cards?\b|\$\{cardName\} cards?\b/gi;
const ANKI_NOTE = /\bAnki notes?\b|\bnote types?\b/gi;
const WIKTIONARY_ENTRY = /\bWiktionary entr(?:y|ies)\b/gi;

export interface TextRule {
  name: string;
  test: (text: string) => boolean;
}

/** What a sentence a person reads may not say. A word is a word, never a card, a note or an entry. */
export const TEXT_RULES: readonly TextRule[] = [
  { name: "here", test: (s) => /\bhere\b/i.test(s) },
  { name: "card that is not an Anki card", test: (s) => /\bcards?\b/i.test(s.replace(ANKI_CARD, "")) },
  { name: "note that is not an Anki note", test: (s) => /\bnotes?\b/i.test(s.replace(ANKI_NOTE, "")) },
  { name: "the deck that is not an Anki deck", test: (s) => /\bthe deck\b/i.test(s) && !/\bAnki deck\b/i.test(s) },
  { name: "parked or set aside", test: (s) => /\bparked\b|\bset aside\b|\bset apart\b/i.test(s) },
  { name: "snapshot", test: (s) => /\bsnapshots?\b/i.test(s) },
  { name: "entry", test: (s) => /\bentry\b|\bentries\b/i.test(s.replace(WIKTIONARY_ENTRY, "")) },
  { name: "card or note alone", test: (s) => /^(?:cards?|notes?)$/i.test(s.trim()) },
];

/** An identifier with a Note or a Card in its name that is not about Anki: a word is a word in the code too. */
export const ANKI_NAME = /[Aa]nki|Tree|Fixture|NoteID/;
export const WORD_NAME = /[a-z0-9](?:Notes?|Cards?)(?![a-z])|^(?:Notes?|Cards?)(?![a-z])/;

/**
 * A variable, a parameter or a property that is just note, notes, card or cards. In a file that handles what Anki holds it names
 * an Anki note or an Anki card, which is what Anki calls them; anywhere else it would be a word called by another name.
 */
export const BARE_NAME = /^(?:notes?|cards?)$/;

/** A sentence or a comment about how the project used to be: the project says what it is. */
export const HISTORY = /\b(?:earlier|older|previous|former|prior) (?:version|engine|release)s?\b|\bused to be\b|\bmade before\b|\blegacy\b|\bmigrat\w*/i;
