import fs from "node:fs";
import { NextResponse } from "next/server";
import { NOT_A_BACKUP } from "@/lib/backup-zip";
import { Refused } from "@/lib/errors";
import { refuseCrossSite } from "@/lib/origin";
import { context, handle } from "@/lib/server";
import { importBackup, incomingFile } from "@/lib/snapshots";
import { MAX_IMPORT_BYTES, saveBody, TooLargeError } from "@/lib/upload";

export const dynamic = "force-dynamic";

export const POST = (req: Request) =>
  handle(async () => {
    const refused = refuseCrossSite(req);
    if (refused) return refused;
    if (Number(req.headers.get("content-length")) > MAX_IMPORT_BYTES) throw new TooLargeError();
    if (!req.body) throw new Refused(NOT_A_BACKUP);
    const { store } = context();
    const incoming = incomingFile(store.root);
    try {
      await saveBody(req.body, incoming, MAX_IMPORT_BYTES);
      return NextResponse.json({ snapshot: importBackup(store.root, incoming) });
    } finally {
      fs.rmSync(incoming, { force: true });
    }
  });
