import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BottomNav } from "@/components/BottomNav";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { getFeed, toggleReaction, type FeedItem, type ReactionType } from "@/lib/feed.functions";

export const Route = createFileRoute("/_authenticated/feed")({
  head: () => ({ meta: [{ title: "Your Story — Commit" }] }),
  component: FeedPage,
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

const REACTIONS: { type: ReactionType; emoji: string }[] = [
  { type: "heart", emoji: "❤️" },
  { type: "fire", emoji: "🔥" },
  { type: "clap", emoji: "👏" },
  { type: "muscle", emoji: "💪" },
];

function relativeTime(iso: string) {
  const then = new Date(iso).getTime();
  const now = Date.now();
  const diff = Math.max(0, now - then);
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min${mins === 1 ? "" : "s"} ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hour${hrs === 1 ? "" : "s"} ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function initials(name: string | null | undefined) {
  if (!name) return "·";
  return name
    .split(" ")
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

function FeedPage() {
  const navigate = useNavigate();
  const fetchFeed = useServerFn(getFeed);
  const toggle = useServerFn(toggleReaction);
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["feed"],
    queryFn: () => fetchFeed(),
  });

  const reactM = useMutation({
    mutationFn: (vars: { checkinId: string; reactionType: ReactionType }) =>
      toggle({ data: vars }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["feed"] }),
  });

  const items = data?.items ?? [];

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <header className="mx-auto w-full max-w-md px-5 pt-12 pb-6">
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">Your Story</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Everything that's happened between you.
        </p>
      </header>

      <main className="flex-1 mx-auto w-full max-w-md px-5 pb-28">
        {isLoading ? (
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="rounded-2xl bg-card border border-border/60 p-4 shadow-[var(--shadow-soft)]">
                <div className="flex items-start gap-3">
                  <div className="skeleton h-10 w-10 rounded-full" />
                  <div className="flex-1 space-y-2">
                    <div className="skeleton h-4 w-3/4" />
                    <div className="skeleton h-3 w-1/3" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyState onCheckin={() => navigate({ to: "/checkin" })} />
        ) : (
          <div className="space-y-3">
            {items.map((item) => (
              <FeedCard
                key={item.id}
                item={item}
                onReact={(type) => {
                  if (!item.checkin_id) return;
                  reactM.mutate({ checkinId: item.checkin_id, reactionType: type });
                }}
              />
            ))}
          </div>
        )}
      </main>

      <BottomNav />
    </div>
  );
}

function EmptyState({ onCheckin }: { onCheckin: () => void }) {
  return (
    <div className="flex flex-col items-center text-center pt-12">
      <div className="relative h-32 w-44 mb-8">
        <div className="absolute left-0 top-2 h-28 w-28 rounded-full bg-accent/70 mix-blend-multiply" />
        <div className="absolute right-0 top-2 h-28 w-28 rounded-full bg-primary mix-blend-multiply" />
      </div>
      <h2 className="text-xl font-semibold text-foreground">This is where your story begins.</h2>
      <p className="mt-2 text-sm text-muted-foreground max-w-xs">
        Check in today and start writing it.
      </p>
      <button
        onClick={onCheckin}
        className="mt-7 h-12 px-7 rounded-xl bg-accent text-accent-foreground font-medium shadow-sm hover:opacity-95 transition"
      >
        Check in now
      </button>
    </div>
  );
}

function FeedCard({
  item,
  onReact,
}: {
  item: FeedItem;
  onReact: (type: ReactionType) => void;
}) {
  switch (item.event_type) {
    case "checkin":
      return <CheckinCard item={item} onReact={onReact} />;
    case "streak_milestone":
      return <MilestoneCard item={item} />;
    case "streak_extended":
      // non-milestone streak extension — render as a soft note
      return <StreakNoteCard item={item} />;
    case "grace_day_used":
      return <GraceCard item={item} />;
    case "streak_broke":
      return <BrokeCard item={item} />;
    case "partner_joined":
      return <PartnerJoinedCard item={item} />;
    case "streak_restarted":
      return <RestartedCard item={item} />;
    default:
      return <CheckinCard item={item} onReact={onReact} />;
  }
}

/* ---------- card variants ---------- */

function CheckinCard({
  item,
  onReact,
}: {
  item: FeedItem;
  onReact: (type: ReactionType) => void;
}) {
  const name = item.user?.name ?? "Someone";
  const label = item.commitment ? COMMITMENT_LABEL[item.commitment.commitment_type] ?? "their habit" : "their habit";

  return (
    <article className="rounded-2xl bg-card p-4 shadow-[var(--shadow-soft)] border border-border/60">
      <div className="flex items-start gap-3">
        <Avatar className="h-10 w-10 ring-1 ring-border">
          {item.user?.avatar_url ? <AvatarImage src={item.user.avatar_url} /> : null}
          <AvatarFallback className="bg-secondary text-foreground text-xs font-medium">
            {initials(name)}
          </AvatarFallback>
        </Avatar>
        <div className="flex-1 min-w-0">
          <p className="text-[15px] text-foreground leading-snug">
            <span className="font-medium">{name}</span> completed{" "}
            <span className="font-medium">{label}</span>
          </p>
          <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
            <span aria-hidden>•</span>
            <span>{relativeTime(item.created_at)}</span>
          </div>
        </div>
      </div>

      {item.checkin_id ? (
        <div className="mt-3 flex items-center gap-1.5">
          {REACTIONS.map((r) => {
            const found = item.reactions?.find((x) => x.type === r.type);
            const mine = found?.mine ?? false;
            const count = found?.count ?? 0;
            return (
              <button
                key={r.type}
                onClick={() => onReact(r.type)}
                className={
                  "h-8 px-2.5 rounded-full text-sm flex items-center gap-1 transition " +
                  (mine
                    ? "bg-accent/20 ring-1 ring-accent"
                    : "bg-secondary hover:bg-secondary/80")
                }
                aria-label={`React ${r.type}`}
              >
                <span>{r.emoji}</span>
                {count > 0 ? (
                  <span className="text-xs text-muted-foreground">{count}</span>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </article>
  );
}

function MilestoneCard({ item }: { item: FeedItem }) {
  const days = item.milestone_days ?? 0;
  return (
    <article
      className="rounded-2xl p-6 text-center border border-accent/40"
      style={{
        background:
          "linear-gradient(135deg, color-mix(in oklch, var(--color-accent) 28%, transparent), color-mix(in oklch, var(--color-accent) 12%, transparent))",
      }}
    >
      <div className="text-6xl font-semibold tracking-tight text-foreground leading-none">
        {days}
      </div>
      <div className="mt-1 text-sm font-medium uppercase tracking-[0.18em] text-foreground/70">
        Day Streak
      </div>
      <p className="mt-3 text-[15px] text-foreground/80">
        You've both shown up for {days} days straight.
      </p>
      <p className="mt-2 text-xs text-muted-foreground">{relativeTime(item.created_at)}</p>
    </article>
  );
}

function StreakNoteCard({ item }: { item: FeedItem }) {
  return (
    <article className="rounded-2xl bg-card p-4 border border-border/60">
      <p className="text-sm text-foreground/80">{item.message}</p>
      <p className="mt-1 text-xs text-muted-foreground">{relativeTime(item.created_at)}</p>
    </article>
  );
}

function GraceCard({ item }: { item: FeedItem }) {
  const name = item.user?.name ?? "Someone";
  return (
    <article className="rounded-2xl p-4 border border-border/60 bg-muted/50">
      <p className="text-[15px] text-foreground/90">
        <span className="font-medium">{name}</span> had a tough day.
      </p>
      <p className="mt-1 text-sm text-muted-foreground">Grace day used. Streak protected.</p>
      <p className="mt-2 text-xs text-muted-foreground">{relativeTime(item.created_at)}</p>
    </article>
  );
}

function BrokeCard({ item }: { item: FeedItem }) {
  const m = /(\d+)/.exec(item.message);
  const days = m ? Number(m[1]) : 0;
  const hoursSince = (Date.now() - new Date(item.created_at).getTime()) / 3_600_000;

  return (
    <article className="rounded-2xl bg-card p-5 border border-border/60">
      <p className="text-[15px] font-medium text-foreground">
        Your {days}-day streak ended.
      </p>
      <p className="mt-1.5 text-sm text-muted-foreground">
        That was {days} day{days === 1 ? "" : "s"} of real commitment. It counts.
      </p>
      {hoursSince > 24 ? (
        <p className="mt-3 text-sm font-medium text-accent">Start again →</p>
      ) : null}
      <p className="mt-2 text-xs text-muted-foreground">{relativeTime(item.created_at)}</p>
    </article>
  );
}

function PartnerJoinedCard({ item }: { item: FeedItem }) {
  const name = item.user?.name ?? "Your partner";
  return (
    <article
      className="rounded-2xl p-5 border border-accent/40"
      style={{
        background:
          "linear-gradient(135deg, color-mix(in oklch, var(--color-accent) 20%, transparent), transparent)",
      }}
    >
      <p className="text-[15px] font-medium text-foreground">
        {name} joined your commitment.
      </p>
      <p className="mt-1 text-sm text-foreground/70">Your shared streak starts today.</p>
      <p className="mt-2 text-xs text-muted-foreground">{relativeTime(item.created_at)}</p>
    </article>
  );
}

function RestartedCard({ item }: { item: FeedItem }) {
  const m = /(\d+)/.exec(item.message);
  const days = m ? Number(m[1]) : 0;
  return (
    <article className="rounded-2xl bg-card p-5 border border-border/60">
      <p className="text-lg font-semibold text-foreground">You're back.</p>
      <p className="mt-1 text-sm text-foreground/80">Day 1 of a new streak.</p>
      {days > 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          The {days}-day streak you built together still happened.
        </p>
      ) : null}
      <p className="mt-2 text-xs text-muted-foreground">{relativeTime(item.created_at)}</p>
    </article>
  );
}
