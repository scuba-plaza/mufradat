export type Refusal = Error & { problems?: string[] };

export async function refusal(res: Response): Promise<Refusal> {
  const body = await res.json().catch(() => ({}));
  return Object.assign(new Error(body.error ?? `Request failed (${res.status}).`), { problems: Array.isArray(body.problems) ? (body.problems as string[]) : undefined });
}

/** Calls the app's own API. Throws with the server's message when it refuses. */
export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) throw await refusal(res);
  return (await res.json().catch(() => ({}))) as T;
}

const sendJson = <T,>(method: "POST" | "PUT", url: string, body: unknown) =>
  api<T>(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export const post = <T,>(url: string, body: unknown) => sendJson<T>("POST", url, body);

export const put = <T,>(url: string, body: unknown) => sendJson<T>("PUT", url, body);
