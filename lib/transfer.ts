import "server-only";

/** Reads a request body, but stops when it is too large, whatever size the sender claimed, or takes too long. */
export async function readBody(request: Request, max: number) {
  const reader = request.body?.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  let late = false;
  const timer = setTimeout(() => {
    late = true;
    void reader?.cancel().catch(() => {});
  }, 60_000);
  try {
    for (let part = await reader?.read(); part?.value; part = await reader?.read()) {
      size += part.value.length;
      if (size > max) {
        void reader?.cancel().catch(() => {});
        return undefined;
      }
      parts.push(part.value);
    }
  } finally {
    clearTimeout(timer);
  }
  return late ? undefined : Buffer.concat(parts);
}

// Apart, so slow uploads cannot keep admins from opening files. An upload can hold its place for a minute, so there are more.
const places = { upload: { moving: new Set<string>(), max: 8 }, download: { moving: new Set<string>(), max: 3 } };

/** Files are held in memory, so one per person and only a few in total move at a time. */
export async function transfer(way: keyof typeof places, userId: string, work: () => Promise<Response>) {
  const { moving, max } = places[way];
  if (moving.size >= max || moving.has(userId)) {
    return Response.json({ error: "Other files are being moved right now. Try again in a few seconds." }, { status: 503, headers: { "Retry-After": "5" } });
  }
  moving.add(userId);
  try {
    return await work();
  } finally {
    moving.delete(userId);
  }
}
