import { NextResponse } from "next/server";
import { writeConfig } from "@/lib/config";
import { fail, handle, readJson } from "@/lib/server";
import { checkSettings, readSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

/** Every setting of the config file: what it says, what applies without it, and whether an environment variable decides it. */
export const GET = () => handle(() => NextResponse.json({ settings: readSettings() }));

/** Changes the config file. A value of null, or an empty one, takes the key out so that its default applies. */
export const PUT = (req: Request) =>
  handle(async () => {
    const checked = checkSettings(await readJson(req));
    if ("error" in checked) return fail(checked.error);
    writeConfig(checked.updates);
    return NextResponse.json({ settings: readSettings() });
  });
