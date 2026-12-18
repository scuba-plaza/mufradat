import { describe, expect, it } from "vitest";
import { FLAGS, flagOf, flagTitle } from "./anki/flags";

describe("the Anki flags", () => {
  it("number the colours as Anki does", () => {
    expect(Object.fromEntries(FLAGS.map((f) => [f.number, f.colour]))).toEqual({
      1: "red", 2: "orange", 3: "green", 4: "blue", 5: "pink", 6: "turquoise", 7: "purple",
    });
  });

  it("reserve six colours for a kind of error each and leave turquoise free", () => {
    expect(Object.fromEntries(FLAGS.map((f) => [f.colour, f.fix]))).toEqual({
      purple: "hint", red: "audio", orange: "arabic", blue: "english", green: "example", pink: "forms", turquoise: null,
    });
    expect(FLAGS.map((f) => f.label)).toEqual([
      "Hint missing", "Audio wrong", "Arabic wrong", "English wrong", "Example poor", "Forms/details wrong", "Free",
    ]);
  });

  it("are named by colour and by the error they stand for, never by colour alone", () => {
    expect(FLAGS.map((f) => flagTitle(f))).toEqual([
      "Purple flag: Hint missing", "Red flag: Audio wrong", "Orange flag: Arabic wrong", "Blue flag: English wrong",
      "Green flag: Example poor", "Pink flag: Forms/details wrong", "Turquoise flag",
    ]);
  });

  it("finds a flag by its number, and no flag for none or a number Anki does not use", () => {
    expect(flagOf(7)?.colour).toBe("purple");
    expect(flagOf(0)).toBeUndefined();
    expect(flagOf(8)).toBeUndefined();
  });
});
