import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const DEFAULT_DECK_DESCRIPTION = "The most common Modern Standard Arabic words in frequency order, with fully vowelled examples.";

export interface Config {
  workspace: string;
  mistralApiKey: string;
  mistralAgentId: string;
  /** Null when the config has none. */
  mistralAgentVersion: number | null;
  googleCredentials: string;
  ttsVoice: string;
  audioRate: number;
  /** Anki's collection file, read by the sync and never written. */
  ankiCollection: string;
  /** The one root deck: Anki cards are exported into it or a subdeck of it, and the sync reads it and its subdecks. */
  deckName: string;
  /** The description Anki shows for the root deck, written into the package of an export. */
  deckDescription: string;
  modelId: number;
}

const home = () => os.homedir();
export const configPath = () => path.join(process.env.XDG_CONFIG_HOME || path.join(home(), ".config"), "mufradat", "config.toml");

/** Reads `key = "text"`, `key = 12` and comment lines. */
function parseToml(text: string): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  text.split("\n").forEach((raw, i) => {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) return;
    const m = line.match(/^([A-Za-z_][\w]*)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|(-?\d+(?:\.\d+)?))\s*(?:#.*)?$/);
    if (!m) throw new Error(`config.toml line ${i + 1} is not understood: ${line.split("=")[0].trim()}`);
    out[m[1]] = m[2] !== undefined ? m[2].replace(/\\(["\\])/g, "$1") : Number(m[3]);
  });
  return out;
}

export const expand = (p: string) => (p.startsWith("~/") ? path.join(home(), p.slice(2)) : p);

/** What the config file says, key by key; nothing when there is no file. */
export function readConfigValues(): Record<string, string | number> {
  const file = configPath();
  if (!fs.existsSync(file)) return {};
  if ((fs.statSync(file).mode & 0o077) !== 0) {
    throw new Error(`${file} must be readable only by you. Run: chmod 600 ${file}`);
  }
  return parseToml(fs.readFileSync(file, "utf8"));
}

export type SettingKind = "text" | "path" | "secret" | "integer" | "number";
export type SettingGroup = "anki" | "workspace" | "audio" | "examples";

/** One setting of the config file: the one place that says what it is called, what it holds, what applies without it and what it may be. */
export interface SettingDef {
  /** The key in config.toml. */
  key: string;
  field: keyof Config;
  group: SettingGroup;
  /** What the setting is called inside a sentence: The deck name … */
  noun: string;
  kind: SettingKind;
  /** What applies when neither the file nor the environment says anything. */
  fallback: () => string | number | null;
  /** The environment variable that wins over the file. */
  env?: string;
  help?: string;
  /** The longest text, in characters. */
  max?: number;
  /** The lowest number, and the highest when there is one. */
  min?: number;
  top?: number;
}

export const SETTINGS: readonly SettingDef[] = [
  {
    key: "deck_name", field: "deckName", group: "anki", noun: "Anki deck name", kind: "text", max: 200, fallback: () => "Arabic MSA Core",
    help: "The one Anki deck: an export puts Anki cards in it or in a subdeck of it, and Sync with Anki reads it and its subdecks.",
  },
  {
    key: "deck_description", field: "deckDescription", group: "anki", noun: "Anki deck description", kind: "text", max: 1000, fallback: () => DEFAULT_DECK_DESCRIPTION,
    help: "What Anki shows for the Anki deck. An export writes it into the package, and importing the package sets it on the Anki deck, replacing the one there.",
  },
  {
    key: "anki_collection", field: "ankiCollection", group: "anki", noun: "Anki collection file", kind: "path", env: "MUFRADAT_ANKI_COLLECTION",
    fallback: () => path.join(home(), ".local", "share", "Anki2", "User 1", "collection.anki2"),
    help: "Anki's collection file. Sync with Anki reads a copy of it and never writes to it.",
  },
  {
    key: "model_id", field: "modelId", group: "anki", noun: "note type id", kind: "integer", min: 1, fallback: () => 1_700_000_000_002,
    help: "Anki's id for the note type. An Anki note keeps the note type it was exported with: use the id it was first exported with.",
  },
  {
    key: "workspace", field: "workspace", group: "workspace", noun: "workspace folder", kind: "path", env: "MUFRADAT_WORKSPACE",
    fallback: () => path.join(home(), ".local", "share", "mufradat"),
    help: "The folder with the words, the clips and the backups. Mufradat opens the folder you name, with the words that are in it, or none.",
  },
  {
    key: "google_credentials_file", field: "googleCredentials", group: "audio", noun: "Google credentials file", kind: "path", env: "GOOGLE_APPLICATION_CREDENTIALS",
    fallback: () => "", help: "A service account file, or application default credentials.",
  },
  { key: "tts_voice", field: "ttsVoice", group: "audio", noun: "voice", kind: "text", max: 100, fallback: () => "ar-XA-Chirp3-HD-Achernar" },
  { key: "audio_rate", field: "audioRate", group: "audio", noun: "speaking rate", kind: "number", min: 0.25, top: 4, fallback: () => 0.9, help: "From 0.25 to 4." },
  { key: "mistral_api_key", field: "mistralApiKey", group: "examples", noun: "Mistral API key", kind: "secret", env: "MISTRAL_API_KEY", fallback: () => "" },
  { key: "mistral_agent_id", field: "mistralAgentId", group: "examples", noun: "Mistral agent id", kind: "text", max: 100, fallback: () => "", help: "The Mistral agent that writes the examples." },
  { key: "mistral_agent_version", field: "mistralAgentVersion", group: "examples", noun: "Mistral agent version", kind: "integer", min: 0, fallback: () => null, help: "The version of that agent." },
];

/** The config as it is now: each setting from its environment variable, else the file, else its default. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const file = readConfigValues();
  const config: Record<string, unknown> = {};
  for (const s of SETTINGS) {
    const number = s.kind === "integer" || s.kind === "number";
    const raw = (s.env && env[s.env]) || file[s.key];
    const value = typeof raw === (number ? "number" : "string") ? raw : s.fallback();
    config[s.field] = s.kind === "path" && typeof value === "string" ? expand(value) : value;
  }
  return config as unknown as Config;
}

const VALUE_LINE = /^(\s*)([A-Za-z_]\w*)(\s*=\s*)(?:"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?)(\s*(?:#.*)?)$/;

const literal = (value: string | number): string =>
  typeof value === "number" ? String(value) : `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

/**
 * Changes the config file the way a person would: a key with a value is changed where it stands, with the comment after it, a key
 * with null is removed, a key the file lacks is added at the end, and every other line is left as it is. The file stays readable only by you.
 */
export function writeConfig(changes: Record<string, string | number | null>): void {
  const keys = Object.keys(changes);
  if (keys.length === 0) return;
  const file = configPath();
  const text = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  const found = new Set<string>();
  const out: string[] = [];
  for (const line of text === "" ? [] : text.replace(/\n$/, "").split("\n")) {
    const m = line.match(VALUE_LINE);
    const value = m && Object.hasOwn(changes, m[2]) ? changes[m[2]] : undefined;
    if (!m || value === undefined) {
      out.push(line);
      continue;
    }
    found.add(m[2]);
    if (value !== null) out.push(`${m[1]}${m[2]}${m[3]}${literal(value)}${m[4]}`);
  }
  for (const key of keys) {
    const value = changes[key];
    if (value !== null && !found.has(key)) out.push(`${key} = ${literal(value)}`);
  }
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const temporary = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, out.length === 0 ? "" : `${out.join("\n")}\n`, { mode: 0o600 });
  fs.renameSync(temporary, file);
}
