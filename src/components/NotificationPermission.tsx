import { useState } from "react";
import { subscribeToPush, captureTimezone, pushSupported } from "@/lib/push";

export function NotificationPermission({
  onDone,
}: {
  onDone: (granted: boolean) => void;
}) {
  const [loading, setLoading] = useState(false);

  async function enable() {
    setLoading(true);
    await captureTimezone();
    const result = await subscribeToPush();
    setLoading(false);
    onDone(result.ok);
  }

  async function maybeLater() {
    await captureTimezone();
    onDone(false);
  }

  return (
    <div className="animate-fade-in flex flex-col items-center text-center pt-6">
      <div className="h-16 w-16 rounded-[16px] bg-accent/15 flex items-center justify-center mb-6">
        <svg
          width="32"
          height="32"
          viewBox="0 0 24 24"
          fill="none"
          stroke="var(--color-accent)"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9z" />
          <path d="M10 21a2 2 0 0 0 4 0" />
        </svg>
      </div>

      <h1 className="text-[26px] font-semibold tracking-tight text-foreground leading-tight">
        Stay in sync with your partner
      </h1>
      <p className="mt-3 text-[15px] text-muted-foreground leading-relaxed max-w-sm">
        Get notified when they check in, when your streak hits milestones, and if you're about to
        miss a day.
      </p>

      <div className="mt-10 w-full space-y-3">
        <button
          onClick={enable}
          disabled={loading || !pushSupported()}
          className="w-full rounded-[12px] bg-accent text-accent-foreground py-4 text-[15px] font-semibold hover:opacity-95 active:scale-[0.99] transition disabled:opacity-50"
        >
          {loading ? "Just a moment…" : "Enable notifications"}
        </button>
        <button
          onClick={maybeLater}
          disabled={loading}
          className="w-full text-sm text-muted-foreground hover:text-foreground transition py-2"
        >
          Maybe later
        </button>
      </div>

      {!pushSupported() && (
        <p className="mt-6 text-xs text-muted-foreground max-w-xs">
          Your browser doesn't support push notifications yet. You can still use Commit — we'll
          remind you in-app.
        </p>
      )}
    </div>
  );
}
