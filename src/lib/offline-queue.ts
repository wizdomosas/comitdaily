// Simple localStorage-backed queue for offline check-ins.
// On reconnect, replay pending items via the provided sender.

const KEY = "commit.offline.checkins.v1";

type PendingCheckin = { id: string; commitmentId: string; at: number };

function read(): PendingCheckin[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(KEY) || "[]");
  } catch {
    return [];
  }
}

function write(items: PendingCheckin[]) {
  if (typeof window === "undefined") return;
  localStorage.setItem(KEY, JSON.stringify(items));
}

export function queueCheckin(commitmentId: string) {
  const items = read();
  if (items.some((i) => i.commitmentId === commitmentId)) return;
  items.push({ id: crypto.randomUUID(), commitmentId, at: Date.now() });
  write(items);
}

export function hasPending() {
  return read().length > 0;
}

export async function flushCheckins(
  send: (commitmentId: string) => Promise<unknown>
) {
  const items = read();
  if (!items.length) return;
  const remaining: PendingCheckin[] = [];
  for (const it of items) {
    try {
      await send(it.commitmentId);
    } catch {
      remaining.push(it);
    }
  }
  write(remaining);
}
