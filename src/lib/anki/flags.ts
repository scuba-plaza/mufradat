/** One of Anki's seven flags. Six are reserved in Mufradat for a kind of error each; `fix` is the word the search takes for it. */
export interface Flag {
  number: number;
  colour: string;
  fix: string | null;
  label: string;
  meaning: string;
}

/** In the order they are offered. The colours and numbers are Anki's own. */
export const FLAGS: readonly Flag[] = [
  { number: 7, colour: "purple", fix: "hint", label: "Hint missing", meaning: "a similar word exists and the English hint that tells them apart is missing" },
  { number: 1, colour: "red", fix: "audio", label: "Audio wrong", meaning: "the audio is missing or wrong" },
  { number: 2, colour: "orange", fix: "arabic", label: "Arabic wrong", meaning: "the vowel marks or the spelling are wrong" },
  { number: 4, colour: "blue", fix: "english", label: "English wrong", meaning: "the English meaning or the example translation is wrong" },
  { number: 3, colour: "green", fix: "example", label: "Example poor", meaning: "the example sentence is unnatural or does not make the word clear" },
  { number: 5, colour: "pink", fix: "forms", label: "Forms/details wrong", meaning: "a plural, masdar, root, gender, verb form or part of speech is wrong" },
  { number: 6, colour: "turquoise", fix: null, label: "Free", meaning: "free for your own use" },
];

export const flagOf = (number: number): Flag | undefined => FLAGS.find((f) => f.number === number);

/** The colour and, for a reserved flag, the error it stands for. */
export const flagTitle = (f: Flag): string => `${f.colour[0].toUpperCase()}${f.colour.slice(1)} flag${f.fix ? `: ${f.label}` : ""}`;
