import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { context } from "@/lib/server";
import type { SettingView } from "@/lib/settings";
import { tempWorkspace } from "@/lib/testing/workspace";
import { GET, PUT } from "./route";

const put = (body: unknown) =>
  PUT(new Request("http://127.0.0.1/api/settings", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
const settingsOf = async (res: Response) => Object.fromEntries(((await res.json()).settings as SettingView[]).map((s) => [s.key, s]));

describe("the settings through the API", () => {
  const home = tempWorkspace();
  const file = () => path.join(home(), "config", "mufradat", "config.toml");

  it("lists every setting with what the file says, and which of them an environment variable decides", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    const all = await settingsOf(res);
    expect(Object.keys(all)).toHaveLength(11);
    expect(all.deck_name).toMatchObject({ value: "", fallback: "Arabic MSA Core", env: null });
    expect(all.workspace.env).toBe("MUFRADAT_WORKSPACE");
  });

  it("writes the changes into the config file, and the app uses them from the next request on", async () => {
    const res = await put({ values: { deck_name: "Arabic", deck_description: "Words for the course", audio_rate: "1.1" } });
    expect(res.status).toBe(200);
    expect(await settingsOf(res)).toMatchObject({ deck_name: { value: "Arabic" }, deck_description: { value: "Words for the course" }, audio_rate: { value: "1.1" } });
    expect(fs.readFileSync(file(), "utf8")).toBe('deck_name = "Arabic"\ndeck_description = "Words for the course"\naudio_rate = 1.1\n');
    expect(fs.statSync(file()).mode & 0o777).toBe(0o600);
    expect(context().cfg).toMatchObject({ deckName: "Arabic", deckDescription: "Words for the course", audioRate: 1.1 });
    const again = await put({ values: { deck_name: "", audio_rate: null } });
    expect(await settingsOf(again)).toMatchObject({ deck_name: { value: "" }, audio_rate: { value: "" } });
    expect(context().cfg).toMatchObject({ deckName: "Arabic MSA Core", audioRate: 0.9, deckDescription: "Words for the course" });
  });

  it("opens another workspace folder from the next request on, when no environment variable decides it", async () => {
    vi.stubEnv("MUFRADAT_WORKSPACE", "");
    const first = context().store;
    const elsewhere = path.join(home(), "elsewhere");
    expect((await put({ values: { workspace: elsewhere } })).status).toBe(200);
    const { store, cfg } = context();
    expect([cfg.workspace, store.root]).toEqual([elsewhere, elsewhere]);
    expect(first.isOpen()).toBe(false);
    expect(fs.existsSync(path.join(elsewhere, "vocabulary.db"))).toBe(true);
  });

  it("keeps a secret out of every answer, and replaces or removes it on request", async () => {
    const res = await put({ values: { mistral_api_key: "s3cret-key" } });
    const text = await res.clone().text();
    expect(text).not.toContain("s3cret-key");
    expect(await settingsOf(res)).toMatchObject({ mistral_api_key: { value: "", set: true } });
    expect(fs.readFileSync(file(), "utf8")).toBe('mistral_api_key = "s3cret-key"\n');
    expect(await (await GET()).text()).not.toContain("s3cret-key");
    expect(await settingsOf(await put({ values: { mistral_api_key: null } }))).toMatchObject({ mistral_api_key: { set: false } });
    expect(fs.readFileSync(file(), "utf8")).toBe("");
  });

  it("refuses a change it cannot use, in words, and changes nothing", async () => {
    await put({ values: { deck_name: "Arabic" } });
    const before = fs.readFileSync(file(), "utf8");
    for (const [body, message] of [
      [{ values: { audio_rate: 9 } }, "The speaking rate is from 0.25 to 4."],
      [{ values: { deck_name: "Arabic", model_id: "x" } }, "The note type id must be a whole number."],
      [{ values: { workspace: "/tmp/elsewhere" } }, "The workspace folder is set by the environment variable MUFRADAT_WORKSPACE, so change it there."],
      [{ values: { nope: 1 } }, "There is no setting nope."],
      [{}, "Send the settings as values."],
    ] as const) {
      const res = await put(body);
      expect([res.status, await res.json()]).toEqual([400, { error: message }]);
    }
    expect(fs.readFileSync(file(), "utf8")).toBe(before);
  });
});
