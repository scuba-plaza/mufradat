import path from "node:path";
import { defaults, readConfigValues, type Config } from "./config";
import { deckPath } from "./subdeck";

export type SettingKind = "text" | "path" | "secret" | "integer" | "number";
export type SettingGroup = "anki" | "workspace" | "audio" | "examples";

interface SettingDef {
  /** The key in config.toml. */
  key: string;
  field: keyof Config;
  group: SettingGroup;
  /** What the setting is called inside a sentence: The deck name … */
  noun: string;
  kind: SettingKind;
  /** The environment variable that wins over the file. */
  env?: string;
  /** What a text may hold at most. */
  max?: number;
  min?: number;
  top?: number;
}

const SETTINGS: readonly SettingDef[] = [
  { key: "deck_name", field: "deckName", group: "anki", noun: "Anki deck name", kind: "text", max: 200 },
  { key: "deck_description", field: "deckDescription", group: "anki", noun: "Anki deck description", kind: "text", max: 1000 },
  { key: "anki_collection", field: "ankiCollection", group: "anki", noun: "Anki collection file", kind: "path", env: "MUFRADAT_ANKI_COLLECTION" },
  { key: "model_id", field: "modelId", group: "anki", noun: "note type id", kind: "integer", min: 1 },
  { key: "workspace", field: "workspace", group: "workspace", noun: "workspace folder", kind: "path", env: "MUFRADAT_WORKSPACE" },
  { key: "google_credentials_file", field: "googleCredentials", group: "audio", noun: "Google credentials file", kind: "path", env: "GOOGLE_APPLICATION_CREDENTIALS" },
  { key: "tts_voice", field: "ttsVoice", group: "audio", noun: "voice", kind: "text", max: 100 },
  { key: "audio_rate", field: "audioRate", group: "audio", noun: "speaking rate", kind: "number", min: 0.25, top: 4 },
  { key: "mistral_api_key", field: "mistralApiKey", group: "examples", noun: "Mistral API key", kind: "secret", env: "MISTRAL_API_KEY" },
  { key: "mistral_agent_id", field: "mistralAgentId", group: "examples", noun: "Mistral agent id", kind: "text", max: 100 },
  { key: "mistral_agent_version", field: "mistralAgentVersion", group: "examples", noun: "Mistral agent version", kind: "integer", min: 0 },
];

export interface SettingView {
  key: string;
  group: SettingGroup;
  label: string;
  kind: SettingKind;
  /** What the file says, as text; what the environment says when it decides; never a secret. */
  value: string;
  /** What applies when nothing says otherwise, as text. */
  fallback: string;
  /** For a secret: whether one is set, in the file or in the environment. */
  set: boolean;
  /** The environment variable that decides the setting, when it is set. */
  env: string | null;
}

const capital = (noun: string) => `${noun[0].toUpperCase()}${noun.slice(1)}`;

/** Every setting of the config file as the web page shows it. */
export function readSettings(environment: NodeJS.ProcessEnv = process.env): SettingView[] {
  const file = readConfigValues();
  const fallback = defaults();
  return SETTINGS.map((s) => {
    const env = s.env && environment[s.env] ? s.env : null;
    const inFile = file[s.key];
    const secret = s.kind === "secret";
    return {
      key: s.key,
      group: s.group,
      label: capital(s.noun),
      kind: s.kind,
      value: secret ? "" : env ? (environment[s.env!] as string) : inFile === undefined ? "" : String(inFile),
      fallback: String(fallback[s.field] ?? ""),
      set: secret && (env !== null || (typeof inFile === "string" && inFile !== "")),
      env,
    };
  });
}

type Update = string | number | null;
type Checked = { updates: Record<string, Update> } | { error: string };

const CONTROL = /\p{Cc}/u;

function check(s: SettingDef, raw: unknown): Update | { error: string } {
  const The = `The ${s.noun}`;
  if (raw === null) return null;
  if (s.kind === "integer" || s.kind === "number") {
    if (typeof raw !== "string" && typeof raw !== "number") return { error: `${The} must be a number.` };
    const text = String(raw).trim();
    if (text === "") return null;
    if (s.kind === "number" ? !/^-?\d+(\.\d+)?$/.test(text) : !/^-?\d+$/.test(text)) {
      return { error: `${The} must be a ${s.kind === "number" ? "number" : "whole number"}.` };
    }
    const value = Number(text);
    if (s.kind === "integer" && (value < 0 || !Number.isSafeInteger(value))) return { error: `${The} must be a whole number.` };
    if (s.top !== undefined && (value < s.min! || value > s.top)) return { error: `${The} is from ${s.min} to ${s.top}.` };
    if (s.top === undefined && s.min !== undefined && value < s.min) return { error: `${The} must be at least ${s.min}.` };
    return value;
  }
  if (typeof raw !== "string") return { error: `${The} must be text.` };
  const text = raw.trim();
  if (text === "") return null;
  if (CONTROL.test(text)) return { error: `${The} cannot hold control characters or line breaks.` };
  if (s.kind === "secret") return text;
  if (s.max !== undefined && [...text].length > s.max) return { error: `${The} is at most ${s.max} characters.` };
  if (s.kind === "path") {
    return text.startsWith("~/") || path.isAbsolute(text) ? text : { error: `${The} must be a full path, or start with ~/.` };
  }
  if (s.key === "deck_name") {
    return deckPath(text) ?? { error: `${The} cannot have an empty part between ::.` };
  }
  return text;
}

/** Reads the body of a change of settings: what each key should be in the file, null for taking it out so that its default applies. */
export function checkSettings(body: unknown, environment: NodeJS.ProcessEnv = process.env): Checked {
  const values = typeof body === "object" && body !== null ? (body as { values?: unknown }).values : undefined;
  if (typeof values !== "object" || values === null || Array.isArray(values)) return { error: "Send the settings as values." };
  const updates: Record<string, Update> = {};
  for (const [key, raw] of Object.entries(values)) {
    const setting = SETTINGS.find((s) => s.key === key);
    if (!setting) return { error: `There is no setting ${key}.` };
    if (setting.env && environment[setting.env]) {
      return { error: `The ${setting.noun} is set by the environment variable ${setting.env}, so change it there.` };
    }
    const value = check(setting, raw);
    if (typeof value === "object" && value !== null) return value;
    updates[key] = value;
  }
  return { updates };
}
