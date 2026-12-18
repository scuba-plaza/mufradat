/** One value a setting may take, with how the page shows it and the group it is listed under. */
export interface Choice {
  value: string;
  label: string;
  group: string;
}

const voice = (family: string, group: string, names: readonly [string, "female" | "male"][]): Choice[] =>
  names.map(([name, gender]) => ({ value: `ar-XA-${family}-${name}`, label: `${name}, ${gender}`, group }));

/** The Arabic voices of Google Cloud Text-to-Speech, best first. */
export const VOICES: readonly Choice[] = [
  ...voice("Chirp3-HD", "Chirp 3: HD", [
    ["Achernar", "female"], ["Achird", "male"], ["Algenib", "male"], ["Algieba", "male"], ["Alnilam", "male"], ["Aoede", "female"],
    ["Autonoe", "female"], ["Callirrhoe", "female"], ["Charon", "male"], ["Despina", "female"], ["Enceladus", "male"], ["Erinome", "female"],
    ["Fenrir", "male"], ["Gacrux", "female"], ["Iapetus", "male"], ["Kore", "female"], ["Laomedeia", "female"], ["Leda", "female"],
    ["Orus", "male"], ["Puck", "male"], ["Pulcherrima", "female"], ["Rasalgethi", "male"], ["Sadachbia", "male"], ["Sadaltager", "male"],
    ["Schedar", "male"], ["Sulafat", "female"], ["Umbriel", "male"], ["Vindemiatrix", "female"], ["Zephyr", "female"], ["Zubenelgenubi", "male"],
  ]),
  ...voice("Wavenet", "WaveNet", [["A", "female"], ["B", "male"], ["C", "male"], ["D", "female"]]),
  ...voice("Standard", "Standard", [["A", "female"], ["B", "male"], ["C", "male"], ["D", "female"]]),
];
