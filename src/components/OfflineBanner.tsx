import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { performCheckin } from "@/lib/home.functions";
import { flushCheckins, hasPending } from "@/lib/offline-queue";

export function OfflineBanner() {
  const [online, setOnline] = useState(
    typeof navigator === "undefined" ? true : navigator.onLine
  );
  const [pending, setPending] = useState(false);
  const checkInFn = useServerFn(performCheckin);
  const qc = useQueryClient();

  useEffect(() => {
    const on = () => {
      setOnline(true);
      // Flush queue when we regain connectivity
      flushCheckins((commitmentId) =>
        checkInFn({ data: { commitmentId } })
      ).then(() => {
        setPending(hasPending());
        qc.invalidateQueries();
      });
    };
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    setPending(hasPending());
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, [checkInFn, qc]);

  if (online && !pending) return null;

  return (
    <div
      role="status"
      className="sticky top-0 z-40 w-full bg-foreground text-background px-4 py-2 text-center text-[13px] font-medium select-none"
    >
      {online
        ? "Syncing your check-in…"
        : "You're offline. Your check-in will sync when you reconnect."}
    </div>
  );
}
