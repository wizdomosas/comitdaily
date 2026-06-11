import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { getInviteByToken, acceptInvite, type InviteData } from "@/lib/invite.functions";

export const Route = createFileRoute("/invite/$token")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "You've been invited — Commit" },
      { name: "description", content: "Someone wants you to commit with them." },
    ],
  }),
  component: InvitePage,
});

const CATEGORY_LABEL: Record<string, string> = {
  health: "Health",
  faith: "Faith",
  personal_growth: "Personal Growth",
};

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

function InvitePage() {
  const { token } = Route.useParams();
  const navigate = useNavigate();
  const fetchInvite = useServerFn(getInviteByToken);
  const acceptFn = useServerFn(acceptInvite);

  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  const [accepting, setAccepting] = useState(false);
  const [acceptError, setAcceptError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    supabase.auth.getUser().then(({ data }) => {
      if (mounted) setUserId(data.user?.id ?? null);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      setUserId(session?.user?.id ?? null);
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const { data, isLoading, error } = useQuery({
    queryKey: ["invite", token],
    queryFn: () => fetchInvite({ data: { token } }),
  });

  async function handleAccept() {
    if (userId === undefined) return;
    if (!userId) {
      // Store token & redirect to auth
      try {
        localStorage.setItem("pending_invite_token", token);
      } catch {
        /* ignore */
      }
      navigate({ to: "/auth" });
      return;
    }
    setAccepting(true);
    setAcceptError(null);
    try {
      await acceptFn({ data: { token } });
      try {
        localStorage.removeItem("pending_invite_token");
      } catch {
        /* ignore */
      }
      navigate({ to: "/home" });
    } catch (err) {
      setAcceptError(err instanceof Error ? err.message : "Something went wrong");
      setAccepting(false);
    }
  }

  return (
    <div
      className="relative min-h-screen w-full overflow-hidden"
      style={{
        background:
          "linear-gradient(180deg, #1A1A2E 0%, #2C2C44 22%, #FAFAF8 78%, #FAFAF8 100%)",
      }}
    >
      <div className="relative mx-auto w-full max-w-md min-h-screen px-6 py-12 flex flex-col">
        {isLoading || userId === undefined ? (
          <LoadingState />
        ) : error ? (
          <ExpiredState onCreate={() => navigate({ to: "/auth" })} />
        ) : data?.status !== "valid" || !data.commitment || !data.inviter ? (
          <ExpiredState onCreate={() => navigate({ to: "/auth" })} />
        ) : (
          <ValidInvite
            data={data}
            isLoggedIn={!!userId}
            accepting={accepting}
            acceptError={acceptError}
            onAccept={handleAccept}
          />
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */

function LoadingState() {
  return (
    <div className="flex-1 flex items-center justify-center">
      <div className="h-10 w-10 rounded-full border-2 border-white/30 border-t-white animate-spin" />
    </div>
  );
}

function ExpiredState({ onCreate }: { onCreate: () => void }) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center text-center animate-fade-in">
      <div className="h-16 w-16 rounded-full bg-white/10 border border-white/15 flex items-center justify-center mb-6">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      </div>
      <h1 className="text-[26px] font-semibold text-white tracking-tight">
        This invitation has expired
      </h1>
      <p className="mt-3 text-[15px] text-white/70 max-w-xs">
        The link is no longer valid. You can still start your own commitment.
      </p>
      <button
        onClick={onCreate}
        className="mt-10 rounded-[12px] bg-accent text-accent-foreground px-8 py-4 text-[15px] font-semibold hover:opacity-95 transition"
      >
        Create your own commitment
      </button>
    </div>
  );
}

function ValidInvite({
  data,
  isLoggedIn,
  accepting,
  acceptError,
  onAccept,
}: {
  data: InviteData;
  isLoggedIn: boolean;
  accepting: boolean;
  acceptError: string | null;
  onAccept: () => void;
}) {
  const inviter = data.inviter!;
  const c = data.commitment!;
  const inviterName = inviter.name?.trim() || "Someone";
  const commitmentLabel = COMMITMENT_LABEL[c.commitment_type] || c.commitment_type;
  const startedDate = new Date(c.started_at || c.created_at);
  const dateLabel = startedDate.toLocaleDateString(undefined, {
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  return (
    <div className="flex-1 flex flex-col animate-fade-in">
      {/* Section 1 — Header */}
      <div className="flex flex-col items-center text-center pt-6">
        {inviter.avatar_url ? (
          <img
            src={inviter.avatar_url}
            alt={inviterName}
            className="h-20 w-20 rounded-full object-cover border-2 border-white/30 shadow-lg"
          />
        ) : (
          <div className="h-20 w-20 rounded-full bg-white/15 border-2 border-white/25 flex items-center justify-center text-white text-2xl font-semibold shadow-lg">
            {inviterName.charAt(0).toUpperCase()}
          </div>
        )}
        <p className="mt-5 text-[13px] uppercase tracking-[0.18em] text-white/60">
          An invitation
        </p>
        <h1
          className="mt-3 text-white tracking-tight leading-[1.05]"
          style={{ fontWeight: 700, fontSize: "clamp(28px, 8vw, 38px)" }}
        >
          <span className="block">{inviterName}</span>
          <span className="block text-white/85">has made a commitment.</span>
        </h1>
      </div>

      {/* Commitment card */}
      <div className="mt-8 rounded-[16px] bg-white/[0.06] backdrop-blur-sm border border-white/15 p-6">
        <div className="flex items-center gap-3">
          <span className="text-xs uppercase tracking-[0.14em] text-white/60">
            {CATEGORY_LABEL[c.category] || c.category}
          </span>
        </div>
        <p className="mt-3 text-[26px] font-semibold text-white leading-tight">
          {commitmentLabel}
        </p>
        <p className="mt-1 text-[15px] text-white/75">
          {c.target_label} every day
        </p>
        <div className="mt-5 pt-5 border-t border-white/10">
          <p className="text-[13px] text-white/55">
            {inviterName} started this commitment on {dateLabel}
          </p>
        </div>
      </div>

      {/* Section 2 — The Ask */}
      <div className="mt-10 text-center px-2">
        <p className="text-[19px] font-semibold text-foreground leading-snug">
          They want you to do this with them.
        </p>
        <p className="mt-3 text-[14px] text-foreground/70 leading-relaxed">
          When both of you check in daily, your streak grows. When one of you
          misses, it breaks. You're in this together.
        </p>
      </div>

      {/* Section 3 — Action */}
      <div className="mt-8">
        <button
          onClick={onAccept}
          disabled={accepting}
          className="w-full rounded-[12px] bg-accent text-accent-foreground py-4 text-[16px] font-semibold hover:opacity-95 active:scale-[0.99] transition disabled:opacity-60"
        >
          {accepting
            ? "Joining…"
            : isLoggedIn
              ? `Accept and Join ${inviterName}`
              : `Accept and Join ${inviterName}`}
        </button>
        {acceptError && (
          <p className="mt-3 text-center text-sm text-miss">{acceptError}</p>
        )}
      </div>

      {/* Section 4 — Footer */}
      <p className="mt-10 mb-2 text-center text-[13px] text-foreground/55">
        Not ready to commit? That's okay.
      </p>
    </div>
  );
}
