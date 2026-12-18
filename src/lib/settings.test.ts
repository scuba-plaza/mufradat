import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SETTINGS } from "./config";
import { checkSettings, readSettings } from "./settings";
import { tempWorkspace } from "./testing/workspace";

const env = (over: Record<string, string> = {}): NodeJS.ProcessEnv => ({ NODE_ENV: "test", ...over });

describe("the settings of the config file, as the web page shows them", () => {
  const home = tempWorkspace();
  const configure = (text: string) => {
    const file = path.join(home(), "config", "mufradat", "config.toml");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text, { mode: 0o600 });
  };
  const view = (over: Record<string, string> = {}) => Object.fromEntries(readSettings(env(over)).map((s) => [s.key, s]));

  it("lists every key the config file can hold, each with what the file says and what applies when it says nothing", () => {
    expect(Object.keys(view())).toEqual([
      "deck_name", "deck_description", "anki_collection", "model_id", "workspace", "google_credentials_file", "tts_voice", "audio_rate",
      "mistral_api_key", "mistral_agent_id", "mistral_agent_version",
    ]);
    const nothing = view();
    expect(nothing.deck_name).toMatchObject({ value: "", fallback: "Arabic MSA Core", env: null });
    expect(nothing.audio_rate).toMatchObject({ value: "", fallback: "0.9" });
    configure('deck_name = "Arabic"\naudio_rate = 1.2\nmistral_agent_version = 8\n');
    expect(view().deck_name).toMatchObject({ value: "Arabic", fallback: "Arabic MSA Core" });
    expect(view()).toMatchObject({ audio_rate: { value: "1.2" }, mistral_agent_version: { value: "8" } });
  });

  it("never gives a secret away, and says only whether one is set, in the file or in the environment", () => {
    expect(view().mistral_api_key).toMatchObject({ value: "", set: false });
    configure('mistral_api_key = "s3cret"\n');
    expect(view().mistral_api_key).toMatchObject({ value: "", set: true });
    expect(JSON.stringify(readSettings(env()))).not.toContain("s3cret");
    expect(view({ MISTRAL_API_KEY: "from-env" }).mistral_api_key).toMatchObject({ set: true, env: "MISTRAL_API_KEY" });
  });

  it("says which environment variable wins over a key, when it is set", () => {
    expect(view().workspace.env).toBeNull();
    const set = view({ MUFRADAT_WORKSPACE: "/tmp/w", MUFRADAT_ANKI_COLLECTION: "/tmp/c.anki2", GOOGLE_APPLICATION_CREDENTIALS: "/tmp/g.json" });
    expect([set.workspace.env, set.anki_collection.env, set.google_credentials_file.env]).toEqual([
      "MUFRADAT_WORKSPACE", "MUFRADAT_ANKI_COLLECTION", "GOOGLE_APPLICATION_CREDENTIALS",
    ]);
    expect(set.workspace.value).toBe("/tmp/w");
  });
});

describe("the table of settings", () => {
  it("has a line in the README's sample of the config file for every key, and a help sentence or a reason to need none", () => {
    const readme = fs.readFileSync(path.join(__dirname, "..", "..", "README.md"), "utf8");
    for (const s of SETTINGS) expect(readme, s.key).toMatch(new RegExp(`^\\s+#? ?${s.key} = `, "m"));
    expect(new Set(SETTINGS.map((s) => s.key)).size).toBe(SETTINGS.length);
    expect(new Set(SETTINGS.map((s) => s.field)).size).toBe(SETTINGS.length);
  });
});

describe("the voice", () => {
  it("is one of the Arabic voices of Google, listed by family, and the default is among them", () => {
    const voice = SETTINGS.find((s) => s.key === "tts_voice")!;
    expect(voice.kind).toBe("choice");
    const values = voice.options!.map((o) => o.value);
    expect(new Set(values).size).toBe(values.length);
    expect(values).toContain(voice.fallback());
    expect(values.every((v) => /^ar-XA-(?:Chirp3-HD-[A-Z][a-z]+|Wavenet-[A-D]|Standard-[A-D])$/.test(v))).toBe(true);
    expect([...new Set(voice.options!.map((o) => o.group))]).toEqual(["Chirp 3: HD", "WaveNet", "Standard"]);
    const shown = Object.fromEntries(readSettings(env()).map((v) => [v.key, v]));
    expect(shown.tts_voice.options).toEqual(voice.options);
    expect(shown.deck_name.options).toEqual([]);
  });
});

describe("reading a change of the settings", () => {
  const ok = (values: unknown, over: Record<string, string> = {}) => checkSettings({ values }, env(over));
  const refused = (values: unknown, over: Record<string, string> = {}) => {
    const result = ok(values, over);
    return "error" in result ? result.error : null;
  };

  it("takes text, whole numbers and numbers, and an empty value as taking the key out of the file", () => {
    expect(ok({
      deck_name: "  Arabic  ", deck_description: "Words, fully vowelled.", tts_voice: "ar-XA-Standard-A", mistral_agent_id: "ag_1",
      audio_rate: "1.25", model_id: "1700000000003", mistral_agent_version: 8, mistral_api_key: " key ",
    })).toEqual({
      updates: {
        deck_name: "Arabic", deck_description: "Words, fully vowelled.", tts_voice: "ar-XA-Standard-A", mistral_agent_id: "ag_1",
        audio_rate: 1.25, model_id: 1700000000003, mistral_agent_version: 8, mistral_api_key: "key",
      },
    });
    expect(ok({ deck_name: "", audio_rate: "", mistral_agent_version: "", mistral_api_key: null, tts_voice: " " })).toEqual({
      updates: { deck_name: null, audio_rate: null, mistral_agent_version: null, mistral_api_key: null, tts_voice: null },
    });
    expect(ok({})).toEqual({ updates: {} });
  });

  it("takes a full path, or one that starts with ~/, for a file or a folder", () => {
    expect(ok({ workspace: "~/mufradat", anki_collection: "/home/me/Anki/User 1/collection.anki2", google_credentials_file: "~/g.json" })).toEqual({
      updates: { workspace: "~/mufradat", anki_collection: "/home/me/Anki/User 1/collection.anki2", google_credentials_file: "~/g.json" },
    });
    expect(refused({ workspace: "mufradat" })).toBe("The workspace folder must be a full path, or start with ~/.");
    expect(refused({ anki_collection: "Anki/collection.anki2" })).toBe("The Anki collection file must be a full path, or start with ~/.");
  });

  it("refuses what the file or the app could not use, in words that name the setting", () => {
    expect(refused({ nope: "x" })).toBe("There is no setting nope.");
    expect(refused("text")).toBe("Send the settings as values.");
    expect(refused({ deck_name: 3 })).toBe("The Anki deck name must be text.");
    expect(refused({ deck_name: "a\nb" })).toBe("The Anki deck name cannot hold control characters or line breaks.");
    expect(refused({ deck_name: "Languages::" })).toBe("The Anki deck name cannot have an empty part between ::.");
    expect(refused({ deck_name: "x".repeat(201) })).toBe("The Anki deck name is at most 200 characters.");
    expect(refused({ deck_description: "x".repeat(1001) })).toBe("The Anki deck description is at most 1000 characters.");
    expect(refused({ audio_rate: "fast" })).toBe("The speaking rate must be a number.");
    expect(refused({ audio_rate: 5 })).toBe("The speaking rate is from 0.25 to 4.");
    expect(refused({ tts_voice: "ar-XA-Nope" })).toBe("The voice is not one of the choices.");
    expect(refused({ model_id: "1.5" })).toBe("The note type id must be a whole number.");
    expect(refused({ model_id: 0 })).toBe("The note type id must be at least 1.");
    expect(refused({ mistral_agent_version: -1 })).toBe("The Mistral agent version must be a whole number.");
    expect(refused({ mistral_api_key: "" })).toBeNull();
  });

  it("refuses to change what an environment variable decides, and says which", () => {
    expect(refused({ workspace: "/tmp/other" }, { MUFRADAT_WORKSPACE: "/tmp/w" })).toBe(
      "The workspace folder is set by the environment variable MUFRADAT_WORKSPACE, so change it there.",
    );
    expect(refused({ deck_name: "Arabic" }, { MUFRADAT_WORKSPACE: "/tmp/w" })).toBeNull();
  });
});
