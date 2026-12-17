import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const DEFAULT_DECK_DESCRIPTION = "The most common Modern Standard Arabic words in frequency order, with fully vowelled examples.";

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
  /** The one root deck: cards are exported into it or a subdeck of it, and the sync reads it and its subdecks. */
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

/** What each setting is when neither the config file nor the environment says anything. */
export function defaults(): Config {
  return {
    workspace: path.join(home(), ".local", "share", "mufradat"),
    mistralApiKey: "",
    mistralAgentId: "",
    mistralAgentVersion: null,
    googleCredentials: "",
    ttsVoice: "ar-XA-Chirp3-HD-Achernar",
    audioRate: 0.9,
    ankiCollection: path.join(home(), ".local", "share", "Anki2", "User 1", "collection.anki2"),
    deckName: "Arabic MSA Core",
    deckDescription: DEFAULT_DECK_DESCRIPTION,
    modelId: 1_700_000_000_002,
  };
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const values = readConfigValues();
  const fallback = defaults();
  const text = (key: string, otherwise: string) => (typeof values[key] === "string" ? (values[key] as string) : otherwise);
  const num = (key: string, otherwise: number) => (typeof values[key] === "number" ? (values[key] as number) : otherwise);
  return {
    workspace: expand(env.MUFRADAT_WORKSPACE || text("workspace", fallback.workspace)),
    mistralApiKey: env.MISTRAL_API_KEY || text("mistral_api_key", fallback.mistralApiKey),
    mistralAgentId: text("mistral_agent_id", fallback.mistralAgentId),
    mistralAgentVersion: typeof values.mistral_agent_version === "number" ? values.mistral_agent_version : fallback.mistralAgentVersion,
    googleCredentials: env.GOOGLE_APPLICATION_CREDENTIALS || text("google_credentials_file", fallback.googleCredentials),
    ttsVoice: text("tts_voice", fallback.ttsVoice),
    audioRate: num("audio_rate", fallback.audioRate),
    ankiCollection: expand(env.MUFRADAT_ANKI_COLLECTION || text("anki_collection", fallback.ankiCollection)),
    deckName: text("deck_name", fallback.deckName),
    deckDescription: text("deck_description", fallback.deckDescription),
    modelId: num("model_id", fallback.modelId),
  };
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
