import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  CATEGORIES,
  COMMITMENT_TYPES,
  type Category,
  type CommitmentType,
} from "@/lib/commitments";
import { NotificationPermission } from "@/components/NotificationPermission";
import { notificationPermission } from "@/lib/push";

export const Route = createFileRoute("/_authenticated/onboarding")({
  head: () => ({
    meta: [{ title: "Set your commitment — Commit" }],
  }),
  component: OnboardingPage,
});

type PartnerChoice = "human" | "ai";

function OnboardingPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [category, setCategory] = useState<Category | null>(null);
  const [type, setType] = useState<CommitmentType | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Step 3 sub-states
  const [showMoment, setShowMoment] = useState(false);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [shareMessage, setShareMessage] = useState<string>("");
  // Show the notification-permission gate first time we land on step 3.
  const [showPermission, setShowPermission] = useState(false);

  function goNext() {
    if (step === 1 && category) setStep(2);
    else if (step === 2 && type && target) {
      // Decide whether to show the permission gate before the partner UI.
      const perm = notificationPermission();
      setShowPermission(perm === "default");
      setStep(3);
    }
  }

  function goBack() {
    if (step === 2) setStep(1);
    else if (step === 3) setStep(2);
  }

  function selectCategory(c: Category) {
    setCategory(c);
    if (type && (!COMMITMENT_TYPES[c].some((t) => t.id === type.id))) {
      setType(null);
      setTarget(null);
    }
  }

  function selectType(t: CommitmentType) {
    setType(t);
    // Reset target when switching type
    setTarget(t.targets.length === 1 ? t.targets[0] : null);
  }

  async function createCommitment(partner: PartnerChoice) {
    if (!category || !type || !target) return null;
    setLoading(true);
    setError(null);
    try {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) throw new Error("Not signed in");

      const browserTz =
        (typeof Intl !== "undefined" && Intl.DateTimeFormat().resolvedOptions().timeZone) || "UTC";

      const payload = {
        category,
        commitment_type: type.id,
        target_label: target,
        created_by: userData.user.id,
        status: partner === "human" ? "pending_partner" : "active",
        partner_id: null as string | null,
        started_at: partner === "ai" ? new Date().toISOString() : null,
        timezone: browserTz,
      };

      const { data, error } = await supabase
        .from("commitments")
        .insert(payload)
        .select("invite_token")
        .single();
      if (error) throw error;
      return data.invite_token as string;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      return null;
    } finally {
      setLoading(false);
    }
  }

  async function handleInvitePartner() {
    if (!type || !target) return;
    setShowMoment(true);
    // Pre-create commitment while moment shows
    const tokenPromise = createCommitment("human");
    const [token] = await Promise.all([
      tokenPromise,
      new Promise((r) => setTimeout(r, 2000)),
    ]);
    setShowMoment(false);
    if (!token) return;

    const { data: userData } = await supabase.auth.getUser();
    const { data: profile } = await supabase
      .from("profiles")
      .select("name")
      .eq("id", userData.user!.id)
      .maybeSingle();
    const name = profile?.name?.trim() || "Someone";
    const url = `${window.location.origin}/invite/${token}`;
    const message = `${name} has made a commitment to ${type.label} (${target}) and wants you to hold them accountable. Join them on Commit: ${url}`;

    setInviteUrl(url);
    setShareMessage(message);

    // Try native share sheet
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title: "Commit with me", text: message, url });
      } catch {
        /* user cancelled — keep the in-page share options visible */
      }
    }
  }

  async function handleAiPartner() {
    const token = await createCommitment("ai");
    if (token) navigate({ to: "/home" });
  }

  return (
    <main className="min-h-screen bg-background px-6 py-8 max-w-md mx-auto flex flex-col">
      <Progress step={step} total={3} />

      <div className="flex-1 mt-10">
        {step === 1 && (
          <CategoryStep
            value={category}
            onSelect={selectCategory}
          />
        )}
        {step === 2 && category && (
          <CommitmentStep
            category={category}
            type={type}
            target={target}
            onSelectType={selectType}
            onSelectTarget={setTarget}
            onBack={goBack}
          />
        )}
        {step === 3 && type && target && showPermission && (
          <NotificationPermission onDone={() => setShowPermission(false)} />
        )}
        {step === 3 && type && target && !showPermission && (
          <PartnerStep
            commitmentLabel={type.label}
            target={target}
            loading={loading}
            inviteUrl={inviteUrl}
            shareMessage={shareMessage}
            showMoment={showMoment}
            onInvite={handleInvitePartner}
            onAi={handleAiPartner}
            onContinueToHome={() => navigate({ to: "/home" })}
            onBack={goBack}
            error={error}
          />
        )}
      </div>

      {step < 3 && (
        <div className="pt-6">
          <button
            disabled={(step === 1 && !category) || (step === 2 && (!type || !target))}
            onClick={goNext}
            className="w-full rounded-[12px] bg-accent text-accent-foreground py-4 text-[15px] font-semibold hover:opacity-95 active:scale-[0.99] transition disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Continue
          </button>
          {step === 2 && (
            <button onClick={goBack} className="mt-3 w-full text-sm text-muted-foreground hover:text-foreground transition py-2">
              ← Back
            </button>
          )}
        </div>
      )}
    </main>
  );
}

/* -------------------------------------------------------------------------- */
/*  Progress                                                                  */
/* -------------------------------------------------------------------------- */

function Progress({ step, total }: { step: number; total: number }) {
  return (
    <div className="flex justify-center gap-2 pt-2">
      {Array.from({ length: total }).map((_, i) => (
        <div
          key={i}
          className={`h-2.5 w-2.5 rounded-full transition ${
            i < step ? "bg-accent" : "bg-border"
          }`}
        />
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Step 1 — Category                                                         */
/* -------------------------------------------------------------------------- */

function CategoryStep({
  value,
  onSelect,
}: {
  value: Category | null;
  onSelect: (c: Category) => void;
}) {
  return (
    <div className="animate-fade-in">
      <h1 className="text-[28px] font-semibold tracking-tight text-foreground leading-tight">
        What do you want to commit to?
      </h1>
      <p className="mt-3 text-[15px] text-muted-foreground">
        Choose one area to focus on.
      </p>

      <div className="space-y-4 mt-8">
        {CATEGORIES.map((c) => {
          const selected = value === c.id;
          return (
            <button
              key={c.id}
              onClick={() => onSelect(c.id)}
              className={`w-full text-left rounded-[16px] border p-5 transition flex items-center gap-4 ${
                selected
                  ? "border-accent bg-accent/10"
                  : "border-border bg-card hover:border-foreground/30"
              }`}
            >
              <CategoryIcon icon={c.icon} selected={selected} />
              <div className="flex-1">
                <p className="text-[17px] font-semibold text-foreground">{c.label}</p>
                <p className="text-sm text-muted-foreground mt-0.5">{c.examples}</p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function CategoryIcon({ icon, selected }: { icon: "flame" | "star" | "book"; selected: boolean }) {
  const stroke = selected ? "var(--color-accent)" : "var(--color-primary)";
  const common = {
    width: 28,
    height: 28,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke,
    strokeWidth: 1.6,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  return (
    <div
      className={`h-12 w-12 rounded-[12px] flex items-center justify-center flex-shrink-0 transition ${
        selected ? "bg-accent/20" : "bg-muted"
      }`}
    >
      {icon === "flame" && (
        <svg {...common}>
          <path d="M12 2c1 4 5 5 5 10a5 5 0 1 1-10 0c0-2 1-3 2-4-.5 2 1 3 2 3 0-3 1-6 1-9z" />
        </svg>
      )}
      {icon === "star" && (
        <svg {...common}>
          <path d="M12 3l2.6 5.5 6 .9-4.4 4.2 1 6L12 16.8 6.8 19.6l1-6L3.4 9.4l6-.9L12 3z" />
        </svg>
      )}
      {icon === "book" && (
        <svg {...common}>
          <path d="M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2V5z" />
          <path d="M8 7h7M8 11h7" />
        </svg>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Step 2 — Commitment + target                                              */
/* -------------------------------------------------------------------------- */

function CommitmentStep({
  category,
  type,
  target,
  onSelectType,
  onSelectTarget,
  onBack,
}: {
  category: Category;
  type: CommitmentType | null;
  target: string | null;
  onSelectType: (t: CommitmentType) => void;
  onSelectTarget: (t: string) => void;
  onBack: () => void;
}) {
  return (
    <div className="animate-fade-in">
      <button
        onClick={onBack}
        className="text-sm text-muted-foreground hover:text-foreground transition mb-4"
      >
        ← Back
      </button>
      <h1 className="text-[28px] font-semibold tracking-tight text-foreground leading-tight">
        What specifically will you do?
      </h1>
      <p className="mt-3 text-[15px] text-muted-foreground">
        Pick something small enough to do on a hard day.
      </p>

      <div className="space-y-3 mt-8">
        {COMMITMENT_TYPES[category].map((t) => {
          const selected = type?.id === t.id;
          return (
            <button
              key={t.id}
              onClick={() => onSelectType(t)}
              className={`w-full text-left rounded-[16px] border p-4 transition ${
                selected
                  ? "border-accent bg-accent/10"
                  : "border-border bg-card hover:border-foreground/30"
              }`}
            >
              <p className="text-[16px] font-semibold text-foreground">{t.label}</p>
            </button>
          );
        })}
      </div>

      {type && (
        <div className="mt-8 animate-fade-in">
          <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground mb-3">
            Choose a target
          </p>
          <div className="flex flex-wrap gap-2">
            {type.targets.map((tg) => {
              const selected = target === tg;
              return (
                <button
                  key={tg}
                  onClick={() => onSelectTarget(tg)}
                  className={`rounded-[12px] px-4 py-3 text-sm font-medium border transition ${
                    selected
                      ? "border-accent bg-accent text-accent-foreground"
                      : "border-border bg-card text-foreground hover:border-foreground/30"
                  }`}
                >
                  {tg}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Step 3 — Partner                                                          */
/* -------------------------------------------------------------------------- */

function PartnerStep({
  commitmentLabel,
  target,
  loading,
  inviteUrl,
  shareMessage,
  showMoment,
  onInvite,
  onAi,
  onContinueToHome,
  onBack,
  error,
}: {
  commitmentLabel: string;
  target: string;
  loading: boolean;
  inviteUrl: string | null;
  shareMessage: string;
  showMoment: boolean;
  onInvite: () => void;
  onAi: () => void;
  onContinueToHome: () => void;
  onBack: () => void;
  error: string | null;
}) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(t);
  }, [copied]);

  function copy() {
    if (!shareMessage) return;
    navigator.clipboard?.writeText(shareMessage);
    setCopied(true);
  }

  function openWhatsApp() {
    if (!shareMessage) return;
    const url = `https://wa.me/?text=${encodeURIComponent(shareMessage)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  }

  function shareOther() {
    if (!navigator.share || !inviteUrl) return;
    navigator.share({ title: "Commit with me", text: shareMessage, url: inviteUrl }).catch(() => {});
  }

  if (showMoment) {
    return (
      <div className="flex-1 flex items-center justify-center min-h-[60vh] animate-fade-in">
        <p className="text-[24px] font-semibold tracking-tight text-foreground text-center px-4 leading-snug">
          This is where it gets real.
        </p>
      </div>
    );
  }

  // Share view (after Invite a Partner)
  if (inviteUrl) {
    return (
      <div className="animate-fade-in">
        <h1 className="text-[26px] font-semibold tracking-tight text-foreground leading-tight">
          Share your invite.
        </h1>
        <p className="mt-3 text-[15px] text-muted-foreground">
          {commitmentLabel} · {target}
        </p>

        <div className="mt-8 rounded-[16px] border border-border bg-card p-5">
          <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
            Your invite message
          </p>
          <p className="mt-3 text-[14px] text-foreground leading-relaxed">{shareMessage}</p>
        </div>

        <div className="mt-6 space-y-3">
          <button
            onClick={openWhatsApp}
            className="w-full rounded-[12px] bg-accent text-accent-foreground py-4 text-[15px] font-semibold hover:opacity-95 active:scale-[0.99] transition"
          >
            Share on WhatsApp
          </button>
          <button
            onClick={copy}
            className="w-full rounded-[12px] bg-card border border-border text-foreground py-4 text-[15px] font-medium hover:border-foreground/30 transition"
          >
            {copied ? "Copied!" : "Copy link"}
          </button>
          {typeof navigator !== "undefined" && "share" in navigator && (
            <button
              onClick={shareOther}
              className="w-full rounded-[12px] text-foreground py-3 text-sm font-medium hover:bg-muted transition"
            >
              More sharing options
            </button>
          )}
        </div>

        <button
          onClick={onContinueToHome}
          className="mt-8 w-full rounded-[12px] bg-primary text-primary-foreground py-4 text-[15px] font-medium hover:opacity-90 transition"
        >
          I've shared it — continue
        </button>
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      <button
        onClick={onBack}
        className="text-sm text-muted-foreground hover:text-foreground transition mb-4"
      >
        ← Back
      </button>
      <h1 className="text-[28px] font-semibold tracking-tight text-foreground leading-tight">
        Who's doing this with you?
      </h1>
      <p className="mt-3 text-[15px] text-muted-foreground leading-relaxed">
        Accountability works better together. Invite someone you trust.
      </p>

      <div className="mt-8 space-y-4">
        {/* Option A — Invite Partner */}
        <button
          onClick={onInvite}
          disabled={loading}
          className="w-full text-left rounded-[16px] p-6 bg-accent/10 border-2 border-accent hover:bg-accent/15 transition disabled:opacity-60"
        >
          <p className="text-[18px] font-semibold text-foreground">Invite a Partner</p>
          <p className="mt-2 text-[14px] text-foreground/70 leading-relaxed">
            Someone you care about holds you accountable.
          </p>
        </button>

        {/* Option B — AI Partner */}
        <button
          onClick={onAi}
          disabled={loading}
          className="w-full text-left rounded-[16px] p-5 bg-card border border-border hover:border-foreground/30 transition disabled:opacity-60"
        >
          <p className="text-[16px] font-semibold text-foreground">Start with AI Partner</p>
          <p className="mt-1.5 text-[13px] text-muted-foreground leading-relaxed">
            Start alone. An AI partner checks in with you daily.
          </p>
          <p className="mt-2 text-[12px] text-accent font-medium">
            You can add a human partner later
          </p>
        </button>
      </div>

      {error && <p className="mt-6 text-sm text-miss">{error}</p>}
    </div>
  );
}
