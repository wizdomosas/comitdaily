import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { BottomNav } from "@/components/BottomNav";
import { CheckinSheet } from "@/components/CheckinFlow";
import { DailyAiCard, AiBridgeBanner } from "@/components/AiPartner";
import { sendReaction } from "@/lib/home.functions";

export const Route = createFileRoute("/_authenticated/home")({
  head: () => ({ meta: [{ title: "Home — Commit" }] }),
  component: HomePage,
});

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

const REACTIONS: { type: "heart" | "fire" | "clap" | "muscle"; emoji: string }[] = [
  { type: "heart", emoji: "❤️" },
  { type: "fire", emoji: "🔥" },
  { type: "clap", emoji: "👏" },
  { type: "muscle", emoji: "💪" },
];

/* ---------- date helpers (local) ---------- */
function localDateStr(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
function today() {
  return localDateStr(new Date());
}
function lastNDays(n: number): string[] {
  const out: string[] = [];
  const d = new Date();
  for (let i = n - 1; i >= 0; i--) {
    const dd = new Date(d);
    dd.setDate(d.getDate() - i);
    out.push(localDateStr(dd));
  }
  return out;
}
function startOfMonthStr() {
  const d = new Date();
  return localDateStr(new Date(d.getFullYear(), d.getMonth(), 1));
}

/* ---------- data hook ---------- */
type Profile = { id: string; name: string | null; avatar_url: string | null };

function useHomeData() {
  return useQuery({
    queryKey: ["home"],
    queryFn: async () => {
      const { data: userRes } = await supabase.auth.getUser();
      const user = userRes.user;
      if (!user) throw new Error("Not signed in");

      // Latest commitment where user is creator or partner
      const { data: commitment } = await supabase
        .from("commitments")
        .select("*")
        .or(`created_by.eq.${user.id},partner_id.eq.${user.id}`)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      const me: Profile = {
        id: user.id,
        name: null,
        avatar_url: null,
      };

      if (!commitment) {
        return { user, commitment: null, me, partner: null as Profile | null, checkins: [], streak: null, monthlyCounts: { me: 0, partner: 0 } };
      }

      // Profiles
      const idsToFetch = [commitment.created_by, commitment.partner_id].filter(Boolean) as string[];
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, name, avatar_url")
        .in("id", idsToFetch);

      const profMap = new Map<string, Profile>((profiles ?? []).map((p) => [p.id, p]));
      const meProfile = profMap.get(user.id) ?? me;
      const otherId = commitment.created_by === user.id ? commitment.partner_id : commitment.created_by;
      const partnerProfile = otherId ? profMap.get(otherId) ?? { id: otherId, name: null, avatar_url: null } : null;

      // Recent checkins (30 days)
      const since = lastNDays(30)[0];
      const { data: checkins } = await supabase
        .from("checkins")
        .select("id, user_id, date, checked_in_at")
        .eq("commitment_id", commitment.id)
        .gte("date", since)
        .order("date", { ascending: false });

      // Streak (active row only — history rows have ended_at set)
      const { data: streak } = await supabase
        .from("streaks")
        .select("*")
        .eq("commitment_id", commitment.id)
        .is("ended_at", null)
        .maybeSingle();

      // Monthly counts
      const monthStart = startOfMonthStr();
      const monthCheckins = (checkins ?? []).filter((c) => c.date >= monthStart);
      const meCount = monthCheckins.filter((c) => c.user_id === user.id).length;
      const partnerCount = otherId ? monthCheckins.filter((c) => c.user_id === otherId).length : 0;

      return {
        user,
        commitment,
        me: meProfile,
        partner: partnerProfile,
        checkins: checkins ?? [],
        streak,
        monthlyCounts: { me: meCount, partner: partnerCount },
      };
    },
  });
}

/* ---------- page ---------- */
function HomePage() {
  const { data, isLoading, error } = useHomeData();

  if (isLoading) return <Shell><LoadingState /></Shell>;
  if (error) return <Shell><p className="text-miss text-sm">Couldn't load your home.</p></Shell>;
  if (!data) return null;

  if (!data.commitment) return <Shell><EmptyState /></Shell>;

  return <Shell><HomeContent data={data} /></Shell>;
}

/* ---------- shell ---------- */
function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-background">
      <main className="flex-1 mx-auto w-full max-w-md px-5 pt-4 pb-8">
        {children}
      </main>
      <BottomNav />
    </div>
  );
}

function LoadingState() {
  return (
    <div className="pt-4 animate-fade-in">
      <div className="flex items-center justify-between py-2">
        <div className="skeleton h-5 w-20" />
        <div className="skeleton h-9 w-9 rounded-full" />
      </div>
      <div className="mt-10 flex flex-col items-center gap-4">
        <div className="skeleton h-20 w-32" />
        <div className="skeleton h-4 w-24" />
        <div className="mt-4 flex gap-6">
          <div className="skeleton h-11 w-11 rounded-full" />
          <div className="skeleton h-11 w-11 rounded-full" />
        </div>
      </div>
      <div className="mt-10 skeleton h-40 w-full rounded-[16px]" />
      <div className="mt-8 skeleton h-20 w-full rounded-[16px]" />
    </div>
  );
}

function EmptyState() {
  return (
    <div className="text-center pt-20 animate-fade-in">
      <h1 className="text-2xl font-semibold tracking-tight">Welcome.</h1>
      <p className="mt-3 text-muted-foreground leading-relaxed">
        Start by setting a commitment.
        <br />Invite one person to share it with you.
      </p>
      <Link
        to="/onboarding"
        className="mt-8 inline-flex items-center justify-center rounded-[12px] bg-accent text-accent-foreground px-6 py-4 text-[15px] font-semibold hover:opacity-95 transition"
      >
        Set your commitment
      </Link>
    </div>
  );
}

/* ---------- main content ---------- */
type HomeData = NonNullable<ReturnType<typeof useHomeData>["data"]>;

function HomeContent({ data }: { data: HomeData }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  // checkInFn removed — handled in CheckinSheet
  const reactFn = useServerFn(sendReaction);
  const [sheetOpen, setSheetOpen] = useState(false);

  const c = data.commitment!;
  const userId = data.user.id;
  const partnerId = c.created_by === userId ? c.partner_id : c.created_by;
  const isAiPartner = c.status === "active" && !c.partner_id;
  const isPending = c.status === "pending_partner";

  const today_ = today();
  const meCheckin = data.checkins.find((ck) => ck.user_id === userId && ck.date === today_);
  const partnerCheckin = partnerId
    ? data.checkins.find((ck) => ck.user_id === partnerId && ck.date === today_)
    : null;

  // AI auto check-in at 9am
  const aiCheckedIn = isAiPartner && new Date().getHours() >= 9;
  const partnerDone = isAiPartner ? aiCheckedIn : !!partnerCheckin;
  const meDone = !!meCheckin;

  // check-in handled via CheckinSheet

  const reactMut = useMutation({
    mutationFn: reactFn,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["home"] }),
  });

  const openSheet = () => setSheetOpen(true);

  let state: 1 | 2 | 3 | 4 | 5 | 6 = 1;
  if (isPending) state = 5;
  else if (isAiPartner) state = 6;
  else if (meDone && partnerDone) state = 4;
  else if (meDone && !partnerDone) state = 2;
  else if (!meDone && partnerDone) state = 3;

  const commitmentLabel = COMMITMENT_LABEL[c.commitment_type] || c.commitment_type;

  function copyInvite() {
    const url = `${window.location.origin}/invite/${c.invite_token}`;
    navigator.clipboard?.writeText(url);
  }

  const aiActive = !!(c as { ai_partner_active?: boolean }).ai_partner_active || isAiPartner;
  const aiMode = (c as { ai_partner_mode?: string | null }).ai_partner_mode ?? null;

  return (
    <div className="animate-fade-in">
      <Header me={data.me} />

      {state !== 5 && aiActive && !meDone ? (
        <div className="mt-4">
          <DailyAiCard commitmentId={c.id} show={true} />
        </div>
      ) : null}

      {state !== 5 && !isAiPartner ? (
        <div className="mt-4">
          <AiBridgeBanner commitmentId={c.id} enabled={aiMode !== "primary"} />
        </div>
      ) : null}

      {state !== 5 && (
        <StreakDisplay
          streak={data.streak?.current_streak ?? 0}
          longest={data.streak?.longest_streak ?? 0}
          graceLeft={Math.max(0, 2 - (data.streak?.grace_days_used_this_month ?? 0))}
          me={data.me}
          partner={data.partner}
          meDone={meDone}
          partnerDone={partnerDone}
          isAiPartner={isAiPartner}
          celebrate={state === 4}
        />
      )}

      <div className="mt-8">
        {state === 1 && (
          <NeitherCard
            label={commitmentLabel}
            target={c.target_label}
            isAiPartner={false}
            loading={false}
            onCheckIn={openSheet}
          />
        )}
        {state === 2 && (
          <YouDoneCard
            partnerName={data.partner?.name?.trim() || "Your partner"}
            onReact={(type) =>
              partnerCheckin
                ? reactMut.mutate({ data: { checkinId: partnerCheckin.id, reactionType: type } })
                : null
            }
            reactDisabled={!partnerCheckin || reactMut.isPending}
          />
        )}
        {state === 3 && (
          <PartnerDoneCard
            partnerName={data.partner?.name?.trim() || "Your partner"}
            label={commitmentLabel}
            target={c.target_label}
            loading={false}
            onCheckIn={openSheet}
          />
        )}
        {state === 4 && (
          <BothDoneCard
            label={commitmentLabel}
            target={c.target_label}
          />
        )}
        {state === 5 && (
          <PendingCard
            label={commitmentLabel}
            target={c.target_label}
            inviteUrl={`${typeof window !== "undefined" ? window.location.origin : ""}/invite/${c.invite_token}`}
            onCopy={copyInvite}
            onSwitchToAi={() => navigate({ to: "/onboarding" })}
          />
        )}
        {state === 6 && (
          <NeitherCard
            label={commitmentLabel}
            target={c.target_label}
            isAiPartner
            loading={false}
            onCheckIn={openSheet}
            meDone={meDone}
            aiDone={aiCheckedIn}
          />
        )}
      </div>

      {state !== 5 && (
        <>
          <StreakCalendar
            userId={userId}
            partnerId={partnerId}
            checkins={data.checkins}
            isAiPartner={isAiPartner}
          />
          <QuickStats
            best={data.streak?.longest_streak ?? 0}
            thisMonth={data.monthlyCounts.me}
            partnerPct={data.monthlyCounts.partner}
          />
        </>
      )}

      <CheckinSheet open={sheetOpen} onClose={() => setSheetOpen(false)} />
    </div>
  );
}

/* ---------- header ---------- */
function Header({ me }: { me: Profile }) {
  return (
    <header className="flex items-center justify-between py-2">
      <p
        className="text-foreground"
        style={{ fontWeight: 800, fontSize: 20, letterSpacing: "-0.02em" }}
      >
        Commit
      </p>
      <Link to="/home" className="block">
        <Avatar profile={me} size={36} />
      </Link>
    </header>
  );
}

/* ---------- streak display ---------- */
function StreakDisplay({
  streak, longest, graceLeft, me, partner, meDone, partnerDone, isAiPartner, celebrate,
}: {
  streak: number;
  longest: number;
  graceLeft: number;
  me: Profile;
  partner: Profile | null;
  meDone: boolean;
  partnerDone: boolean;
  isAiPartner: boolean;
  celebrate: boolean;
}) {
  return (
    <section className="mt-6 text-center">
      <p
        className={`text-foreground tabular-nums leading-none ${celebrate ? "streak-pulse" : ""}`}
        style={{ fontSize: 80, fontWeight: 800, letterSpacing: "-0.04em" }}
      >
        {streak}
      </p>
      <p className="mt-2 text-[14px] text-muted-foreground">day streak</p>
      {streak > 0 && (
        <p className="mt-2 text-2xl" aria-hidden>
          <span style={{ color: "var(--color-accent)" }}>🔥</span>
        </p>
      )}

      <div className="mt-6 flex items-center justify-center gap-6">
        <PartnerPill profile={partner} isAi={isAiPartner} done={partnerDone} subtitle={partner?.name?.trim() || (isAiPartner ? "AI Partner" : "Partner")} />
        <div className="text-muted-foreground text-lg">·</div>
        <PartnerPill profile={me} isAi={false} done={meDone} subtitle="You" />
      </div>

      {graceLeft < 2 && (
        <div className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1.5 text-[12px] text-muted-foreground">
          {graceLeft} grace day{graceLeft === 1 ? "" : "s"} remaining this month
        </div>
      )}
      {/* keep longest for stats section */}
      <span className="hidden">{longest}</span>
    </section>
  );
}

function PartnerPill({
  profile, isAi, done, subtitle,
}: { profile: Profile | null; isAi: boolean; done: boolean; subtitle: string }) {
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="relative">
        {isAi ? <AiAvatar size={44} /> : <Avatar profile={profile} size={44} />}
        <StatusDot done={done} />
      </div>
      <p className="text-[12px] text-muted-foreground truncate max-w-[88px]">{subtitle}</p>
    </div>
  );
}

function StatusDot({ done }: { done: boolean }) {
  return (
    <div
      className={`absolute -bottom-0.5 -right-0.5 h-5 w-5 rounded-full border-2 border-background flex items-center justify-center ${
        done ? "bg-success" : "bg-card border-border"
      }`}
      style={done ? {} : { backgroundColor: "var(--color-background)" }}
    >
      {done ? (
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12l5 5L20 7" />
        </svg>
      ) : (
        <div className="h-2.5 w-2.5 rounded-full border border-border" />
      )}
    </div>
  );
}

function Avatar({ profile, size = 36 }: { profile: Profile | null; size?: number }) {
  if (!profile) {
    return (
      <div
        className="rounded-full bg-muted border border-border"
        style={{ width: size, height: size }}
      />
    );
  }
  if (profile.avatar_url) {
    return (
      <img
        src={profile.avatar_url}
        alt={profile.name ?? "Profile"}
        className="rounded-full object-cover border border-border"
        style={{ width: size, height: size }}
      />
    );
  }
  const initial = (profile.name?.trim()?.charAt(0) || "?").toUpperCase();
  return (
    <div
      className="rounded-full bg-primary text-primary-foreground flex items-center justify-center font-semibold"
      style={{ width: size, height: size, fontSize: size * 0.4 }}
    >
      {initial}
    </div>
  );
}

function AiAvatar({ size = 44 }: { size?: number }) {
  return (
    <div
      className="rounded-full flex items-center justify-center border"
      style={{
        width: size,
        height: size,
        background: "linear-gradient(135deg, #1A1A2E 0%, #3a3a5e 100%)",
        borderColor: "rgba(245,166,35,0.4)",
      }}
    >
      <svg width={size * 0.5} height={size * 0.5} viewBox="0 0 24 24" fill="none" stroke="#F5A623" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <rect x="4" y="6" width="16" height="12" rx="3" />
        <circle cx="9" cy="12" r="1.2" fill="#F5A623" />
        <circle cx="15" cy="12" r="1.2" fill="#F5A623" />
        <path d="M12 3v3" />
      </svg>
    </div>
  );
}

/* ---------- action cards ---------- */
function CardWrap({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-[16px] bg-card border border-border p-6 shadow-soft">{children}</div>
  );
}

function NeitherCard({
  label, target, isAiPartner, loading, error, onCheckIn, meDone, aiDone,
}: {
  label: string; target: string; isAiPartner: boolean;
  loading: boolean; error?: string; onCheckIn: () => void;
  meDone?: boolean; aiDone?: boolean;
}) {
  return (
    <CardWrap>
      <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">Today's commitment</p>
      <p className="mt-2 text-[22px] font-semibold text-foreground">{label}</p>
      <p className="text-[14px] text-muted-foreground mt-0.5">{target}</p>
      <p className="mt-4 text-[14px] text-foreground/80">
        {isAiPartner
          ? meDone
            ? "Your AI partner is checking in for you both. Streak safe."
            : aiDone
              ? "Your AI partner already checked in. Your turn."
              : "AI partner will check in at 9 AM. Get yours done early."
          : "Neither of you has checked in yet today."}
      </p>

      {!meDone && (
        <button
          onClick={onCheckIn}
          disabled={loading}
          className="mt-6 w-full rounded-[12px] bg-accent text-accent-foreground py-4 text-[16px] font-semibold hover:opacity-95 active:scale-[0.99] transition disabled:opacity-60"
        >
          {loading ? "Saving…" : "I completed today's commitment"}
        </button>
      )}
      {meDone && (
        <div className="mt-6 flex items-center gap-3 rounded-[12px] bg-success/10 px-4 py-3">
          <div className="h-8 w-8 rounded-full bg-success flex items-center justify-center">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12l5 5L20 7" />
            </svg>
          </div>
          <p className="text-[14px] font-medium text-foreground">You're done for today.</p>
        </div>
      )}
      {error && <p className="mt-3 text-sm text-miss">{error}</p>}
    </CardWrap>
  );
}

function YouDoneCard({
  partnerName, onReact, reactDisabled,
}: { partnerName: string; onReact: (t: "heart"|"fire"|"clap"|"muscle") => void; reactDisabled: boolean }) {
  return (
    <CardWrap>
      <div className="flex items-center gap-3">
        <div className="h-10 w-10 rounded-full bg-success flex items-center justify-center">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12l5 5L20 7" />
          </svg>
        </div>
        <div>
          <p className="text-[15px] font-semibold text-foreground">You're done for today.</p>
          <p className="text-[13px] text-muted-foreground">{partnerName} hasn't checked in yet.</p>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-4 gap-2">
        {REACTIONS.map((r) => (
          <button
            key={r.type}
            onClick={() => onReact(r.type)}
            disabled={reactDisabled}
            className="h-14 rounded-[12px] bg-background border border-border text-2xl flex items-center justify-center hover:border-accent hover:bg-accent/5 transition disabled:opacity-50"
          >
            {r.emoji}
          </button>
        ))}
      </div>
      <p className="mt-3 text-center text-[13px] text-muted-foreground">Nudge them gently</p>
    </CardWrap>
  );
}

function PartnerDoneCard({
  partnerName, label, target, loading, onCheckIn,
}: { partnerName: string; label: string; target: string; loading: boolean; onCheckIn: () => void }) {
  return (
    <CardWrap>
      <div className="flex items-center gap-3">
        <div className="h-10 w-10 rounded-full bg-success flex items-center justify-center">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12l5 5L20 7" />
          </svg>
        </div>
        <div>
          <p className="text-[15px] font-semibold text-foreground">{partnerName} already completed today.</p>
          <p className="text-[13px] text-muted-foreground">{label} · {target}</p>
        </div>
      </div>

      <button
        onClick={onCheckIn}
        disabled={loading}
        className="mt-6 w-full rounded-[12px] bg-accent text-accent-foreground py-4 text-[16px] font-semibold hover:opacity-95 active:scale-[0.99] transition disabled:opacity-60"
      >
        {loading ? "Saving…" : "Complete mine now"}
      </button>
      <p className="mt-3 text-center text-[13px] text-muted-foreground">
        Don't leave them waiting.
      </p>
    </CardWrap>
  );
}

function BothDoneCard({ label, target }: { label: string; target: string }) {
  return (
    <CardWrap>
      <div className="flex items-center justify-center gap-3">
        <div className="h-9 w-9 rounded-full bg-success flex items-center justify-center">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12l5 5L20 7" />
          </svg>
        </div>
        <div className="h-9 w-9 rounded-full bg-success flex items-center justify-center">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12l5 5L20 7" />
          </svg>
        </div>
      </div>
      <p className="mt-5 text-center text-[18px] font-semibold text-foreground leading-snug">
        You both showed up today.
      </p>
      <p className="mt-1 text-center text-[14px] text-muted-foreground">
        That's what this is about.
      </p>
      <p className="mt-5 text-center text-xs uppercase tracking-[0.14em] text-muted-foreground">
        {label} · {target}
      </p>
    </CardWrap>
  );
}

function PendingCard({
  label, target, inviteUrl, onCopy, onSwitchToAi,
}: { label: string; target: string; inviteUrl: string; onCopy: () => void; onSwitchToAi: () => void }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);

  return (
    <CardWrap>
      <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">Waiting</p>
      <p className="mt-2 text-[22px] font-semibold text-foreground">{label}</p>
      <p className="text-[14px] text-muted-foreground mt-0.5">{target}</p>
      <p className="mt-4 text-[14px] text-foreground/80">
        Waiting for your partner to join…
      </p>
      <div className="mt-5 rounded-[12px] bg-background border border-border p-3">
        <p className="text-[12px] font-mono break-all text-foreground/80">{inviteUrl}</p>
      </div>
      <button
        onClick={() => { onCopy(); setCopied(true); }}
        className="mt-4 w-full rounded-[12px] bg-primary text-primary-foreground py-3.5 text-[14px] font-semibold hover:opacity-95 transition"
      >
        {copied ? "Copied!" : "Copy invite link"}
      </button>
      <button
        onClick={onSwitchToAi}
        className="mt-3 w-full text-[13px] text-muted-foreground hover:text-foreground transition py-2"
      >
        Start with AI Partner instead
      </button>
    </CardWrap>
  );
}

/* ---------- calendar ---------- */
function StreakCalendar({
  userId, partnerId, checkins, isAiPartner,
}: {
  userId: string;
  partnerId: string | null;
  checkins: { user_id: string; date: string }[];
  isAiPartner: boolean;
}) {
  const days = useMemo(() => lastNDays(14), []);
  const map = useMemo(() => {
    const m = new Map<string, { me: boolean; partner: boolean }>();
    days.forEach((d) => m.set(d, { me: false, partner: false }));
    checkins.forEach((c) => {
      if (!map_has(m, c.date)) return;
      const slot = m.get(c.date)!;
      if (c.user_id === userId) slot.me = true;
      else if (partnerId && c.user_id === partnerId) slot.partner = true;
    });
    if (isAiPartner) {
      // AI is assumed to check in every past day
      days.forEach((d) => {
        const slot = m.get(d)!;
        if (d < today()) slot.partner = true;
      });
    }
    return m;
  }, [days, checkins, userId, partnerId, isAiPartner]);

  return (
    <section className="mt-10">
      <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground mb-3">
        Last 14 days
      </p>
      <div className="flex gap-2 overflow-x-auto -mx-5 px-5 pb-2">
        {days.map((d) => {
          const slot = map.get(d)!;
          const both = slot.me && slot.partner;
          const half = slot.me !== slot.partner;
          const isToday = d === today();
          const isFuture = d > today();
          const label = new Date(d).getDate();
          return (
            <div key={d} className="flex flex-col items-center flex-shrink-0">
              <div
                className={`h-9 w-9 rounded-full flex items-center justify-center border ${
                  isFuture
                    ? "bg-muted border-border"
                    : both
                      ? "bg-accent border-accent"
                      : half
                        ? "bg-accent/40 border-accent/40"
                        : "border-border bg-card"
                } ${isToday ? "ring-2 ring-accent/40 ring-offset-2 ring-offset-background" : ""}`}
              >
                <span className={`text-[11px] font-semibold ${both ? "text-accent-foreground" : "text-foreground/60"}`}>
                  {label}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function map_has<K, V>(m: Map<K, V>, k: K) { return m.has(k); }

/* ---------- stats ---------- */
function QuickStats({
  best, thisMonth, partnerPct,
}: { best: number; thisMonth: number; partnerPct: number }) {
  const dayOfMonth = new Date().getDate();
  const pct = dayOfMonth > 0 ? Math.round((partnerPct / dayOfMonth) * 100) : 0;
  return (
    <section className="mt-6 grid grid-cols-3 gap-2">
      <Stat label="Best streak" value={`${best}d`} />
      <Stat label="This month" value={`${thisMonth}d`} />
      <Stat label="Partner" value={`${pct}%`} />
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[12px] bg-card border border-border px-3 py-3 text-center">
      <p className="text-[16px] font-semibold text-foreground tabular-nums">{value}</p>
      <p className="text-[11px] text-muted-foreground mt-0.5 truncate">{label}</p>
    </div>
  );
}
