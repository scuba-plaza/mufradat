import fs from "node:fs";
import os from "node:os";
import path from "node:path";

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
  modelId: number;
}

const home = () => os.homedir();
const configPath = () => path.join(process.env.XDG_CONFIG_HOME || path.join(home(), ".config"), "mufradat", "config.toml");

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

const expand = (p: string) => (p.startsWith("~/") ? path.join(home(), p.slice(2)) : p);

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const file = configPath();
  let values: Record<string, string | number> = {};
  if (fs.existsSync(file)) {
    if ((fs.statSync(file).mode & 0o077) !== 0) {
      throw new Error(`${file} must be readable only by you. Run: chmod 600 ${file}`);
    }
    values = parseToml(fs.readFileSync(file, "utf8"));
  }
  const text = (key: string, fallback: string) => (typeof values[key] === "string" ? (values[key] as string) : fallback);
  const num = (key: string, fallback: number) => (typeof values[key] === "number" ? (values[key] as number) : fallback);
  return {
    workspace: expand(env.MUFRADAT_WORKSPACE || text("workspace", path.join(home(), ".local", "share", "mufradat"))),
    mistralApiKey: env.MISTRAL_API_KEY || text("mistral_api_key", ""),
    mistralAgentId: text("mistral_agent_id", ""),
    mistralAgentVersion: typeof values.mistral_agent_version === "number" ? values.mistral_agent_version : null,
    googleCredentials: env.GOOGLE_APPLICATION_CREDENTIALS || text("google_credentials_file", ""),
    ttsVoice: text("tts_voice", "ar-XA-Chirp3-HD-Achernar"),
    audioRate: num("audio_rate", 0.9),
    ankiCollection: expand(env.MUFRADAT_ANKI_COLLECTION || text("anki_collection", path.join(home(), ".local", "share", "Anki2", "User 1", "collection.anki2"))),
    deckName: text("deck_name", "Arabic MSA Core"),
    modelId: num("model_id", 1_700_000_000_002),
  };
}
