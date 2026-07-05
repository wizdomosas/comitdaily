import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { performCheckin, missedCheckin, sendReaction } from "@/lib/home.functions";
import { AiResponseBubble } from "@/components/AiPartner";

const COMMITMENT_LABEL: Record<string, string> = {
  walk_daily: "Walk Daily",
  exercise_daily: "Exercise Daily",
  drink_water: "Drink Water Daily",
  pray_daily: "Pray Daily",
  bible_study: "Bible Study Daily",
  morning_devotion: "Morning Devotion",
  read_daily: "Read Daily",
  journal_daily: "Journal Daily",
  study_daily: "Study Daily",
};

const REACTIONS: { type: "heart" | "fire" | "clap" | "muscle"; emoji: string; label: string }[] = [
  { type: "heart", emoji: "❤️", label: "Love" },
  { type: "fire", emoji: "🔥", label: "Fire" },
  { type: "clap", emoji: "👏", label: "Clap" },
  { type: "muscle", emoji: "💪", label: "Strength" },
];

function localDate(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatToday() {
  return new Date().toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

type Profile = { id: string; name: string | null; avatar_url: string | null };

type FlowData = {
  commitmentId: string;
  commitmentType: string;
  targetLabel: string;
  aiActive: boolean;
  partner: Profile | null;
  partnerCheckinId: string | null;
  partnerDoneToday: boolean;
  currentStreak: number;
  graceRemaining: number;
};

function useFlowData() {
  return useQuery({
    queryKey: ["checkin-flow"],
    queryFn: async (): Promise<FlowData | null> => {
      const { data: userRes } = await supabase.auth.getUser();
      const user = userRes.user;
      if (!user) return null;

      const { data: commitment } = await supabase
        .from("commitments")
        .select("id, commitment_type, target_label, created_by, partner_id, status, ai_partner_active")
        .or(`created_by.eq.${user.id},partner_id.eq.${user.id}`)
        .eq("status", "active")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!commitment) return null;

      const partnerId =
        commitment.created_by === user.id ? commitment.partner_id : commitment.created_by;

      let partner: Profile | null = null;
      if (partnerId) {
        const { data: p } = await supabase
          .from("profiles")
          .select("id, name, avatar_url")
          .eq("id", partnerId)
          .maybeSingle();
        partner = p ?? { id: partnerId, name: null, avatar_url: null };
      }

      const today = localDate();
      let partnerCheckinId: string | null = null;
      if (partnerId) {
        const { data: pc } = await supabase
          .from("checkins")
          .select("id")
          .eq("commitment_id", commitment.id)
          .eq("user_id", partnerId)
          .eq("date", today)
          .maybeSingle();
        partnerCheckinId = pc?.id ?? null;
      }

      const { data: streak } = await supabase
        .from("streaks")
        .select("current_streak, grace_days_used_this_month")
        .eq("commitment_id", commitment.id)
        .is("ended_at", null)
        .maybeSingle();

      return {
        commitmentId: commitment.id,
        commitmentType: commitment.commitment_type,
        targetLabel: commitment.target_label,
        aiActive: !!(commitment as { ai_partner_active?: boolean }).ai_partner_active,
        partner,
        partnerCheckinId,
        partnerDoneToday: !!partnerCheckinId,
        currentStreak: streak?.current_streak ?? 0,
        graceRemaining: Math.max(0, 2 - (streak?.grace_days_used_this_month ?? 0)),
      };
    },
  });
}

type Step = "confirm" | "celebrate" | "missed-grace" | "missed-broken";

export function CheckinFlow({
  onClose,
  embedded = false,
}: {
  onClose?: () => void;
  embedded?: boolean;
}) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data, isLoading } = useFlowData();
  const checkInFn = useServerFn(performCheckin);
  const missedFn = useServerFn(missedCheckin);
  const reactFn = useServerFn(sendReaction);

  const [step, setStep] = useState<Step>("confirm");
  const [resultStreak, setResultStreak] = useState<number>(0);
  const [streakBumped, setStreakBumped] = useState<boolean>(false);
  const [previousStreak, setPreviousStreak] = useState<number>(0);
  const [graceLeft, setGraceLeft] = useState<number>(2);

  const checkInMut = useMutation({
    mutationFn: async (args: { data: { commitmentId: string } }) => {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        const { queueCheckin } = await import("@/lib/offline-queue");
        queueCheckin(args.data.commitmentId);
        return { ok: true as const, queued: true as const, bothCheckedIn: false };
      }
      try {
        return await checkInFn(args);
      } catch (err) {
        // Network failure: queue for retry when back online
        if (typeof navigator !== "undefined" && !navigator.onLine) {
          const { queueCheckin } = await import("@/lib/offline-queue");
          queueCheckin(args.data.commitmentId);
          return { ok: true as const, queued: true as const, bothCheckedIn: false };
        }
        throw err;
      }
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["home"] });
      qc.invalidateQueries({ queryKey: ["checkin-flow"] });
      const before = data?.currentStreak ?? 0;
      const bumped = !!(res && "bothCheckedIn" in res && res.bothCheckedIn);
      setStreakBumped(bumped);
      setResultStreak(bumped ? before + 1 : before);
      // Mark first check-in for install prompt eligibility
      import("@/components/InstallPrompt").then((m) => m.markFirstCheckin()).catch(() => {});
      setStep("celebrate");
    },
  });

  const missedMut = useMutation({
    mutationFn: missedFn,
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["home"] });
      qc.invalidateQueries({ queryKey: ["checkin-flow"] });
      setPreviousStreak(res?.previousStreak ?? 0);
      setGraceLeft(res?.graceRemaining ?? 0);
      setResultStreak(res?.currentStreak ?? 0);
      setStep(res?.graceUsed ? "missed-grace" : "missed-broken");
    },
  });

  const reactMut = useMutation({ mutationFn: reactFn });

  function close() {
    if (onClose) onClose();
    else navigate({ to: "/home" });
  }

  if (isLoading) {
    return (
      <FlowShell embedded={embedded}>
        <div className="flex justify-center pt-24">
          <div className="h-8 w-8 rounded-full border-2 border-border border-t-accent animate-spin" />
        </div>
      </FlowShell>
    );
  }

  if (!data) {
    return (
      <FlowShell embedded={embedded}>
        <div className="text-center pt-24">
          <p className="text-foreground font-semibold text-lg">No active commitment.</p>
          <p className="text-muted-foreground mt-2 text-sm">
            Set one up before you can check in.
          </p>
          <button
            onClick={close}
            className="mt-8 rounded-[12px] bg-accent text-accent-foreground px-6 py-3 text-[15px] font-semibold"
          >
            Close
          </button>
        </div>
      </FlowShell>
    );
  }

  const label = COMMITMENT_LABEL[data.commitmentType] || data.commitmentType;
  const partnerName = data.partner?.name?.trim() || "Your partner";

  return (
    <FlowShell embedded={embedded}>
      {step === "confirm" && (
        <ConfirmScreen
          label={label}
          target={data.targetLabel}
          loading={checkInMut.isPending || missedMut.isPending}
          error={checkInMut.error?.message || missedMut.error?.message}
          onConfirm={() => checkInMut.mutate({ data: { commitmentId: data.commitmentId } })}
          onMissed={() => missedMut.mutate({ data: { commitmentId: data.commitmentId } })}
          onClose={close}
          showClose={!embedded ? false : true}
        />
      )}

      {step === "celebrate" && (
        <CelebrateScreen
          streak={resultStreak}
          bumped={streakBumped}
          partner={data.partner}
          partnerName={partnerName}
          partnerDone={data.partnerDoneToday}
          partnerCheckinId={data.partnerCheckinId}
          aiActive={data.aiActive}
          commitmentId={data.commitmentId}
          onReact={(type) => {
            if (data.partnerCheckinId) {
              reactMut.mutate({
                data: { checkinId: data.partnerCheckinId, reactionType: type },
              });
            }
          }}
          reactSent={reactMut.isSuccess}
          onClose={close}
        />
      )}

      {step === "missed-grace" && (
        <MissedGraceScreen
          graceLeft={graceLeft}
          currentStreak={resultStreak}
          onClose={close}
        />
      )}

      {step === "missed-broken" && (
        <MissedBrokenScreen
          previousStreak={previousStreak}
          partnerName={partnerName}
          onAgain={close}
          onRemind={close}
        />
      )}
    </FlowShell>
  );
}

function FlowShell({
  embedded,
  children,
}: {
  embedded: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={
        embedded
          ? "bg-background rounded-t-[24px] max-h-[92vh] overflow-y-auto"
          : "min-h-screen bg-background"
      }
    >
      <div className="mx-auto w-full max-w-md px-5 pt-6 pb-10">{children}</div>
    </div>
  );
}

/* ---------- screens ---------- */

function ConfirmScreen({
  label,
  target,
  loading,
  error,
  onConfirm,
  onMissed,
  onClose,
  showClose,
}: {
  label: string;
  target: string;
  loading: boolean;
  error?: string;
  onConfirm: () => void;
  onMissed: () => void;
  onClose: () => void;
  showClose: boolean;
}) {
  return (
    <div className="animate-fade-in">
      {showClose && (
        <div className="flex justify-center pb-3">
          <div className="h-1 w-10 rounded-full bg-border" aria-hidden />
        </div>
      )}
      <p className="text-center text-xs uppercase tracking-[0.18em] text-muted-foreground">
        Today's commitment
      </p>
      <p className="mt-2 text-center text-[16px] font-semibold text-foreground">
        {label} <span className="text-muted-foreground font-normal">·</span> {target}
      </p>

      <div className="mt-16 mb-12">
        <h1 className="text-center text-[28px] leading-tight font-semibold text-foreground tracking-tight">
          Did you complete<br />today's commitment?
        </h1>
      </div>

      <button
        onClick={onConfirm}
        disabled={loading}
        className="w-full rounded-[12px] bg-accent text-accent-foreground py-4 text-[16px] font-semibold hover:opacity-95 active:scale-[0.99] transition disabled:opacity-60"
      >
        {loading ? "Saving…" : "Yes, I completed it"}
      </button>

      <div className="mt-6 text-center">
        <button
          onClick={onMissed}
          disabled={loading}
          className="text-[13px] text-muted-foreground hover:text-foreground transition py-2 px-2"
        >
          I missed today
        </button>
      </div>

      {error && <p className="mt-4 text-center text-sm text-miss">{error}</p>}

      {showClose && (
        <div className="mt-8 text-center">
          <button
            onClick={onClose}
            className="text-[13px] text-muted-foreground hover:text-foreground transition"
          >
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}

function DrawCheck() {
  return (
    <>
      <style>{`
        @keyframes draw-check {
          to { stroke-dashoffset: 0; }
        }
        @keyframes pop-circle {
          0% { transform: scale(0.3); opacity: 0; }
          60% { transform: scale(1.08); opacity: 1; }
          100% { transform: scale(1); opacity: 1; }
        }
        .checkmark-circle {
          animation: pop-circle 480ms cubic-bezier(.2,.8,.3,1) forwards;
          transform-origin: center;
        }
        .checkmark-path {
          stroke-dasharray: 32;
          stroke-dashoffset: 32;
          animation: draw-check 520ms 380ms cubic-bezier(.4,.0,.2,1) forwards;
        }
        @keyframes plus-one {
          0% { opacity: 0; transform: translate(8px, 6px) scale(0.6); }
          30% { opacity: 1; transform: translate(8px, -4px) scale(1.1); }
          70% { opacity: 1; transform: translate(8px, -8px) scale(1); }
          100% { opacity: 0; transform: translate(8px, -16px) scale(1); }
        }
        .plus-one {
          animation: plus-one 1600ms 800ms ease-out forwards;
        }
      `}</style>
      <div className="flex justify-center">
        <div className="h-24 w-24 rounded-full bg-accent flex items-center justify-center checkmark-circle">
          <svg width="56" height="56" viewBox="0 0 24 24" fill="none">
            <path
              className="checkmark-path"
              d="M5 12.5 L10 17.5 L19 7.5"
              stroke="white"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </div>
    </>
  );
}

function CelebrateScreen({
  streak,
  bumped,
  partner,
  partnerName,
  partnerDone,
  partnerCheckinId,
  aiActive,
  commitmentId,
  onReact,
  reactSent,
  onClose,
}: {
  streak: number;
  bumped: boolean;
  partner: Profile | null;
  partnerName: string;
  partnerDone: boolean;
  partnerCheckinId: string | null;
  aiActive: boolean;
  commitmentId: string;
  onReact: (t: "heart" | "fire" | "clap" | "muscle") => void;
  reactSent: boolean;
  onClose: () => void;
}) {
  const [revealPartner, setRevealPartner] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setRevealPartner(true), 1500);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="pt-8 animate-fade-in">
      <DrawCheck />

      <p className="mt-8 text-center text-[12px] uppercase tracking-[0.18em] text-muted-foreground">
        {formatToday()}
      </p>

      <h1 className="mt-2 text-center text-[44px] font-semibold tracking-tight text-foreground">
        Done.
      </h1>

      <div className="mt-6 text-center relative">
        <p className="text-[18px] font-medium text-foreground tabular-nums inline-block relative">
          {streak}-day streak
          {bumped && (
            <span
              className="plus-one absolute text-[14px] font-bold"
              style={{ color: "var(--color-accent)", right: -28, top: 0 }}
            >
              +1
            </span>
          )}
        </p>
      </div>

      <div
        className={`mt-12 transition-opacity duration-500 ${
          revealPartner ? "opacity-100" : "opacity-0"
        }`}
      >
        {partnerDone ? (
          <div className="rounded-[16px] bg-card border border-border p-5 text-center">
            <p className="text-[15px] text-foreground">
              So did <span className="font-semibold">{partnerName}</span>.
            </p>
            <p className="mt-1 text-[14px] text-muted-foreground">
              You're both on {streak} day{streak === 1 ? "" : "s"}.
            </p>
            <div className="mt-4 flex items-center justify-center gap-3">
              <AvatarWithCheck profile={partner} />
              <AvatarWithCheck profile={null} self />
            </div>
          </div>
        ) : (
          <div className="rounded-[16px] bg-card border border-border p-5">
            <p className="text-center text-[15px] text-foreground">
              {partnerName} hasn't checked in yet today.
            </p>
            <div className="mt-5 grid grid-cols-4 gap-2">
              {REACTIONS.map((r) => (
                <button
                  key={r.type}
                  onClick={() => onReact(r.type)}
                  disabled={!partnerCheckinId}
                  className="h-14 rounded-[12px] bg-background border border-border text-2xl flex items-center justify-center hover:border-accent hover:bg-accent/5 transition disabled:opacity-40"
                  aria-label={r.label}
                >
                  {r.emoji}
                </button>
              ))}
            </div>
            <p className="mt-3 text-center text-[13px] text-muted-foreground">
              {reactSent ? "Sent." : "Send them something."}
            </p>
          </div>
        )}
      </div>

      {aiActive ? (
        <div className="mt-6">
          <AiResponseBubble commitmentId={commitmentId} />
        </div>
      ) : null}


      <div className="mt-12 text-center">
        <button
          onClick={onClose}
          className="text-[14px] text-muted-foreground hover:text-foreground transition"
        >
          Back to home
        </button>
      </div>
    </div>
  );
}

function AvatarWithCheck({ profile, self = false }: { profile: Profile | null; self?: boolean }) {
  const initial = self
    ? "You"
    : (profile?.name?.trim()?.charAt(0) || "?").toUpperCase();
  return (
    <div className="relative">
      {profile?.avatar_url ? (
        <img
          src={profile.avatar_url}
          alt={profile.name ?? "Partner"}
          className="h-12 w-12 rounded-full object-cover border border-border"
        />
      ) : (
        <div className="h-12 w-12 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-semibold text-sm">
          {initial.slice(0, 1)}
        </div>
      )}
      <div className="absolute -bottom-1 -right-1 h-5 w-5 rounded-full bg-success border-2 border-background flex items-center justify-center">
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12l5 5L20 7" />
        </svg>
      </div>
    </div>
  );
}

function MissedGraceScreen({
  graceLeft,
  currentStreak,
  onClose,
}: {
  graceLeft: number;
  currentStreak: number;
  onClose: () => void;
}) {
  return (
    <div className="pt-16 animate-fade-in">
      <h1 className="text-center text-[36px] font-semibold tracking-tight text-foreground">
        That happens.
      </h1>
      <p className="mt-6 text-center text-[15px] text-foreground/80 leading-relaxed">
        We've used one of your grace days for today.
        <br />
        Your streak is protected.
      </p>

      <div className="mt-10 rounded-[16px] bg-card border border-border p-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[12px] uppercase tracking-[0.14em] text-muted-foreground">Current streak</p>
            <p className="mt-1 text-[28px] font-semibold text-foreground tabular-nums">
              {currentStreak}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[12px] uppercase tracking-[0.14em] text-muted-foreground">Grace left</p>
            <p className="mt-1 text-[28px] font-semibold text-foreground tabular-nums">
              {graceLeft}
            </p>
          </div>
        </div>
      </div>

      <button
        onClick={onClose}
        className="mt-10 w-full rounded-[12px] bg-accent text-accent-foreground py-4 text-[16px] font-semibold hover:opacity-95 transition"
      >
        Back to home
      </button>
    </div>
  );
}

function MissedBrokenScreen({
  previousStreak,
  partnerName,
  onAgain,
  onRemind,
}: {
  previousStreak: number;
  partnerName: string;
  onAgain: () => void;
  onRemind: () => void;
}) {
  return (
    <div className="pt-16 animate-fade-in">
      <h1 className="text-center text-[36px] font-semibold tracking-tight text-foreground">
        That happens.
      </h1>
      <p className="mt-6 text-center text-[17px] text-foreground">
        Your {previousStreak}-day streak has ended.
      </p>
      <p className="mt-5 text-center text-[14px] text-muted-foreground leading-relaxed px-4">
        That was real. {previousStreak} day{previousStreak === 1 ? "" : "s"} of
        showing up with {partnerName}.
      </p>

      <div className="mt-12 space-y-3">
        <button
          onClick={onAgain}
          className="w-full rounded-[12px] bg-accent text-accent-foreground py-4 text-[16px] font-semibold hover:opacity-95 transition"
        >
          Start again tomorrow
        </button>
        <button
          onClick={onRemind}
          className="w-full rounded-[12px] bg-card border border-border text-foreground py-4 text-[15px] font-medium hover:bg-muted transition"
        >
          Set a reminder for tomorrow
        </button>
      </div>
    </div>
  );
}

/* ---------- Modal sheet ---------- */

export function CheckinSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div
        className="absolute inset-0 bg-foreground/40 animate-fade-in"
        onClick={onClose}
        aria-hidden
      />
      <div
        className="relative w-full sm:max-w-md animate-slide-up"
        style={{ animation: "slide-up 280ms cubic-bezier(.2,.8,.3,1)" }}
      >
        <style>{`
          @keyframes slide-up {
            from { transform: translateY(100%); }
            to { transform: translateY(0); }
          }
        `}</style>
        <CheckinFlow embedded onClose={onClose} />
      </div>
    </div>
  );
}
