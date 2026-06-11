import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { CATEGORIES, COMMITMENT_TYPES, type Category } from "@/lib/commitments";

export const Route = createFileRoute("/_authenticated/onboarding")({
  head: () => ({
    meta: [{ title: "Set your commitment — Commit" }],
  }),
  component: OnboardingPage,
});

function OnboardingPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [category, setCategory] = useState<Category | null>(null);
  const [type, setType] = useState<{ id: string; label: string; defaultTarget: string } | null>(null);
  const [target, setTarget] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inviteToken, setInviteToken] = useState<string | null>(null);

  async function handleCreate() {
    if (!category || !type) return;
    setLoading(true);
    setError(null);
    try {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) throw new Error("Not signed in");

      const { data, error } = await supabase
        .from("commitments")
        .insert({
          category,
          commitment_type: type.id,
          target_label: target || type.defaultTarget,
          created_by: userData.user.id,
          status: "pending_partner",
        })
        .select("invite_token")
        .single();
      if (error) throw error;
      setInviteToken(data.invite_token);
      setStep(4);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  const inviteUrl = inviteToken
    ? `${typeof window !== "undefined" ? window.location.origin : ""}/invite/${inviteToken}`
    : "";

  return (
    <main className="min-h-screen bg-background px-6 py-10 max-w-md mx-auto flex flex-col">
      <Progress step={step} total={3} />

      <div className="flex-1 mt-10">
        {step === 1 && (
          <Step
            eyebrow="Step 1 of 3"
            title="What kind of practice?"
            subtitle="Choose the area you want to commit to."
          >
            <div className="space-y-3 mt-8">
              {CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  onClick={() => { setCategory(c.id); setStep(2); }}
                  className={`w-full text-left rounded-2xl border p-5 transition ${
                    category === c.id
                      ? "border-accent bg-card ring-amber"
                      : "border-border bg-card hover:border-foreground/30"
                  }`}
                >
                  <p className="font-medium text-foreground">{c.label}</p>
                  <p className="text-sm text-muted-foreground mt-1">{c.description}</p>
                </button>
              ))}
            </div>
          </Step>
        )}

        {step === 2 && category && (
          <Step
            eyebrow="Step 2 of 3"
            title="What will you do?"
            subtitle="Pick one small thing you can do every day."
          >
            <div className="space-y-3 mt-8">
              {COMMITMENT_TYPES[category].map((t) => (
                <button
                  key={t.id}
                  onClick={() => { setType(t); setTarget(t.defaultTarget); setStep(3); }}
                  className={`w-full text-left rounded-2xl border p-5 transition ${
                    type?.id === t.id
                      ? "border-accent bg-card ring-amber"
                      : "border-border bg-card hover:border-foreground/30"
                  }`}
                >
                  <p className="font-medium text-foreground">{t.label}</p>
                  <p className="text-sm text-muted-foreground mt-1">{t.defaultTarget}</p>
                </button>
              ))}
            </div>
            <BackBtn onClick={() => setStep(1)} />
          </Step>
        )}

        {step === 3 && type && (
          <Step
            eyebrow="Step 3 of 3"
            title="Set your target."
            subtitle="Keep it honest. Something you can do on a hard day."
          >
            <div className="mt-8">
              <label className="block">
                <span className="block text-xs uppercase tracking-[0.14em] text-muted-foreground mb-2 px-1">
                  Daily target
                </span>
                <input
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                  placeholder={type.defaultTarget}
                  className="w-full rounded-xl bg-card border border-border px-5 py-4 text-[15px] focus:outline-none focus:border-accent focus:ring-amber transition"
                />
              </label>
              {error && <p className="text-sm text-miss mt-4">{error}</p>}
              <button
                disabled={loading}
                onClick={handleCreate}
                className="mt-6 w-full rounded-xl bg-primary text-primary-foreground py-4 text-[15px] font-medium hover:opacity-90 transition disabled:opacity-60"
              >
                {loading ? "Creating…" : "Create commitment"}
              </button>
              <BackBtn onClick={() => setStep(2)} />
            </div>
          </Step>
        )}

        {step === 4 && inviteToken && (
          <Step
            eyebrow="Almost there"
            title="Invite your partner."
            subtitle="A streak takes two. Share this link with the person you're committing with."
          >
            <div className="mt-8 rounded-2xl bg-card border border-border p-5">
              <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">Invite link</p>
              <p className="mt-2 font-mono text-sm break-all text-foreground">{inviteUrl}</p>
              <button
                onClick={() => navigator.clipboard?.writeText(inviteUrl)}
                className="mt-4 w-full rounded-xl bg-secondary text-secondary-foreground py-3 text-sm font-medium hover:opacity-90 transition"
              >
                Copy link
              </button>
            </div>
            <button
              onClick={() => navigate({ to: "/home" })}
              className="mt-6 w-full rounded-xl bg-primary text-primary-foreground py-4 text-[15px] font-medium hover:opacity-90 transition"
            >
              Go to home
            </button>
          </Step>
        )}
      </div>
    </main>
  );
}

function Step({
  eyebrow,
  title,
  subtitle,
  children,
}: { eyebrow: string; title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs uppercase tracking-[0.18em] text-accent">{eyebrow}</p>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
      <p className="mt-2 text-[15px] text-muted-foreground leading-relaxed">{subtitle}</p>
      {children}
    </div>
  );
}

function Progress({ step, total }: { step: number; total: number }) {
  const clamped = Math.min(step, total);
  return (
    <div className="flex gap-2">
      {Array.from({ length: total }).map((_, i) => (
        <div
          key={i}
          className={`h-1 flex-1 rounded-full ${i < clamped ? "bg-accent" : "bg-border"}`}
        />
      ))}
    </div>
  );
}

function BackBtn({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="mt-6 w-full text-sm text-muted-foreground hover:text-foreground transition py-2"
    >
      ← Back
    </button>
  );
}
