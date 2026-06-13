import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getDailyAiMessage, getCheckinResponse, evaluateAiBridge } from "@/lib/ai.functions";

/* ---------- AI avatar (simple geometric) ---------- */
function AiAvatar({ size = 36 }: { size?: number }) {
  return (
    <div
      className="relative shrink-0 rounded-full flex items-center justify-center"
      style={{
        width: size,
        height: size,
        background:
          "conic-gradient(from 210deg, var(--color-primary), color-mix(in oklch, var(--color-accent) 60%, var(--color-primary)), var(--color-primary))",
      }}
      aria-hidden
    >
      <div
        className="rounded-full bg-background"
        style={{ width: size * 0.32, height: size * 0.32 }}
      />
    </div>
  );
}

/* ---------- Daily AI check-in card (home) ---------- */
export function DailyAiCard({
  commitmentId,
  show,
}: {
  commitmentId: string;
  show: boolean;
}) {
  const fn = useServerFn(getDailyAiMessage);
  const { data, isLoading, error } = useQuery({
    enabled: show,
    queryKey: ["ai-daily", commitmentId],
    queryFn: () => fn({ data: { commitmentId } }),
    staleTime: 1000 * 60 * 30,
  });

  if (!show) return null;

  return (
    <section
      className="rounded-[16px] bg-card border border-border p-4 shadow-[var(--shadow-soft)] animate-fade-in"
      aria-label="Message from Commit AI"
    >
      <div className="flex items-start gap-3">
        <AiAvatar />
        <div className="min-w-0 flex-1">
          <p className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground font-medium">
            Commit AI
          </p>
          {isLoading ? (
            <div className="mt-2 space-y-2">
              <div className="h-3 w-4/5 rounded bg-muted/70 animate-pulse" />
              <div className="h-3 w-3/5 rounded bg-muted/70 animate-pulse" />
            </div>
          ) : error ? (
            <p className="mt-1 text-[14px] text-muted-foreground">
              Couldn't load today's message.
            </p>
          ) : (
            <p className="mt-1 text-[15px] text-foreground leading-snug">
              {data?.message}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

/* ---------- AI response bubble (celebration) ---------- */
export function AiResponseBubble({ commitmentId }: { commitmentId: string }) {
  const fn = useServerFn(getCheckinResponse);
  const [message, setMessage] = useState<string | null>(null);
  const [reveal, setReveal] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fn({ data: { commitmentId } })
      .then((res) => {
        if (cancelled) return;
        setMessage(res.message);
      })
      .catch(() => {
        if (cancelled) return;
        setMessage("That counts. See you tomorrow.");
      });
    const t = setTimeout(() => setReveal(true), 800);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [commitmentId, fn]);

  return (
    <div
      className={`rounded-[16px] bg-card border border-border p-4 transition-opacity duration-500 ${
        reveal ? "opacity-100" : "opacity-0"
      }`}
    >
      <div className="flex items-start gap-3">
        <AiAvatar size={32} />
        <div className="min-w-0 flex-1">
          <p className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground font-medium">
            Commit AI
          </p>
          {message ? (
            <p className="mt-1 text-[15px] text-foreground leading-snug">{message}</p>
          ) : (
            <div className="mt-2 space-y-2">
              <div className="h-3 w-4/5 rounded bg-muted/70 animate-pulse" />
              <div className="h-3 w-2/5 rounded bg-muted/70 animate-pulse" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------- Bridge mode evaluator + banner ---------- */
export function AiBridgeBanner({
  commitmentId,
  enabled,
}: {
  commitmentId: string;
  enabled: boolean;
}) {
  const fn = useServerFn(evaluateAiBridge);
  const { data } = useQuery({
    enabled,
    queryKey: ["ai-bridge", commitmentId],
    queryFn: () => fn({ data: { commitmentId } }),
    staleTime: 1000 * 60 * 5,
  });

  if (!data?.bridgeActive) return null;

  return (
    <div
      className="rounded-[16px] border border-accent/40 p-4"
      style={{
        background:
          "linear-gradient(135deg, color-mix(in oklch, var(--color-accent) 18%, transparent), transparent)",
      }}
      role="status"
    >
      <div className="flex items-start gap-3">
        <AiAvatar size={32} />
        <div className="min-w-0">
          <p className="text-[14px] font-medium text-foreground">
            {data.justActivated
              ? "Commit is stepping in to keep your streak alive."
              : "AI bridge active — your streak is protected."}
          </p>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            Your partner has been away
            {data.daysAway ? ` for ${data.daysAway} days` : ""}. The AI does not check in
            for them — it just unlocks single-user streak protection while they're away.
          </p>
        </div>
      </div>
    </div>
  );
}
