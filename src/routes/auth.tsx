import { createFileRoute, useNavigate, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/auth")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (data.user) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("name")
        .eq("id", data.user.id)
        .maybeSingle();
      if (profile?.name) throw redirect({ to: "/home" });
    }
  },
  head: () => ({
    meta: [
      { title: "Sign in — Commit" },
      { name: "description", content: "Sign in to Commit." },
    ],
  }),
  component: AuthPage,
});

type Screen = "welcome" | "auth" | "profile";
type Mode = "signup" | "signin";

function AuthPage() {
  const navigate = useNavigate();
  const [screen, setScreen] = useState<Screen>("welcome");
  const [mode, setMode] = useState<Mode>("signup");

  async function handleAuthed() {
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) return;
    const { data: profile } = await supabase
      .from("profiles")
      .select("name")
      .eq("id", userData.user.id)
      .maybeSingle();
    if (profile?.name) {
      const pending = popPendingInviteToken();
      if (pending) navigate({ to: "/invite/$token", params: { token: pending } });
      else navigate({ to: "/home" });
    } else {
      setScreen("profile");
    }
  }

  function handleProfileDone() {
    const pending = popPendingInviteToken();
    if (pending) navigate({ to: "/invite/$token", params: { token: pending } });
    else navigate({ to: "/onboarding" });
  }

  return (
    <div className="relative min-h-screen bg-background overflow-hidden">
      <BackgroundPattern />
      <div className="relative z-10 mx-auto w-full max-w-md min-h-screen flex flex-col">
        {screen === "welcome" && (
          <Welcome
            onStart={() => { setMode("signup"); setScreen("auth"); }}
            onSignIn={() => { setMode("signin"); setScreen("auth"); }}
          />
        )}
        {screen === "auth" && (
          <AuthStep
            mode={mode}
            setMode={setMode}
            onBack={() => setScreen("welcome")}
            onAuthed={handleAuthed}
          />
        )}
        {screen === "profile" && <ProfileStep onDone={handleProfileDone} />}
      </div>
    </div>
  );
}

function popPendingInviteToken(): string | null {
  try {
    const t = localStorage.getItem("pending_invite_token");
    if (t) localStorage.removeItem("pending_invite_token");
    return t;
  } catch {
    return null;
  }
}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Background                                                                */
/* -------------------------------------------------------------------------- */

function BackgroundPattern() {
  return (
    <div
      aria-hidden
      className="absolute inset-0 pointer-events-none"
      style={{
        backgroundImage: `
          linear-gradient(rgba(26,26,46,0.03) 1px, transparent 1px),
          linear-gradient(90deg, rgba(26,26,46,0.03) 1px, transparent 1px)
        `,
        backgroundSize: "40px 40px",
      }}
    />
  );
}

function Screen({ children }: { children: React.ReactNode }) {
  return <div className="flex-1 flex flex-col animate-fade-in">{children}</div>;
}

/* -------------------------------------------------------------------------- */
/*  Welcome                                                                   */
/* -------------------------------------------------------------------------- */

function Welcome({ onStart, onSignIn }: { onStart: () => void; onSignIn: () => void }) {
  return (
    <Screen>
      <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
        <h1
          className="text-foreground"
          style={{ fontWeight: 800, fontSize: "clamp(56px, 18vw, 88px)", letterSpacing: "-0.04em", lineHeight: 1 }}
        >
          Commit
        </h1>
        <p className="mt-5 text-[17px] text-foreground/70">Follow through. Together.</p>
      </div>

      <div className="px-6 pb-10 pt-4 space-y-5">
        <button
          onClick={onStart}
          className="w-full rounded-full bg-accent text-accent-foreground py-4 text-[16px] font-semibold hover:opacity-95 active:scale-[0.99] transition"
        >
          Get Started
        </button>
        <p className="text-center text-sm text-muted-foreground">
          Already have an account?{" "}
          <button onClick={onSignIn} className="text-foreground font-medium underline-offset-4 hover:underline">
            Sign in
          </button>
        </p>
      </div>
    </Screen>
  );
}

/* -------------------------------------------------------------------------- */
/*  Email + Password                                                          */
/* -------------------------------------------------------------------------- */

function AuthStep({
  mode, setMode, onBack, onAuthed,
}: {
  mode: Mode;
  setMode: (m: Mode) => void;
  onBack: () => void;
  onAuthed: () => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setError(null);
    if (!email.trim() || password.length < 6) {
      setError("Enter your email and a password of at least 6 characters.");
      return;
    }
    setLoading(true);
    const fn = mode === "signup"
      ? supabase.auth.signUp({ email: email.trim(), password })
      : supabase.auth.signInWithPassword({ email: email.trim(), password });
    const { error } = await fn;
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    onAuthed();
  }

  return (
    <Screen>
      <Header onBack={onBack} />
      <div className="px-6 flex-1">
        <h1 className="text-[28px] font-semibold tracking-tight text-foreground leading-tight">
          {mode === "signup" ? "Create your account" : "Welcome back"}
        </h1>
        <p className="mt-3 text-[15px] text-muted-foreground">
          {mode === "signup"
            ? "Use your email to get started."
            : "Sign in to keep your streak going."}
        </p>

        <div className="mt-10 space-y-4">
          <input
            type="email"
            inputMode="email"
            autoFocus
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="w-full rounded-xl bg-card border border-border px-5 py-4 text-[15px] focus:outline-none focus:border-accent focus:ring-amber transition"
          />
          <input
            type="password"
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") void submit(); }}
            placeholder="Password"
            className="w-full rounded-xl bg-card border border-border px-5 py-4 text-[15px] focus:outline-none focus:border-accent focus:ring-amber transition"
          />

          {error && <p className="text-sm text-miss">{error}</p>}
        </div>

        <p className="mt-6 text-sm text-muted-foreground text-center">
          {mode === "signup" ? (
            <>
              Already have an account?{" "}
              <button onClick={() => setMode("signin")} className="text-foreground font-medium underline-offset-4 hover:underline">
                Sign in
              </button>
            </>
          ) : (
            <>
              New to Commit?{" "}
              <button onClick={() => setMode("signup")} className="text-foreground font-medium underline-offset-4 hover:underline">
                Create an account
              </button>
            </>
          )}
        </p>
      </div>

      <div className="px-6 pb-10 pt-4">
        <button
          onClick={submit}
          disabled={loading}
          className="w-full rounded-full bg-primary text-primary-foreground py-4 text-[16px] font-semibold hover:opacity-95 transition disabled:opacity-60"
        >
          {loading ? "One moment…" : mode === "signup" ? "Continue" : "Sign in"}
        </button>
      </div>
    </Screen>
  );
}

/* -------------------------------------------------------------------------- */
/*  Profile setup                                                             */
/* -------------------------------------------------------------------------- */

function ProfileStep({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (!name.trim()) return;
    setLoading(true);
    setError(null);
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) {
      setError("Session lost. Please sign in again.");
      setLoading(false);
      return;
    }
    const { error } = await supabase
      .from("profiles")
      .upsert({ id: userData.user.id, name: name.trim() }, { onConflict: "id" });
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    onDone();
  }

  return (
    <Screen>
      <div className="h-14" />
      <div className="px-6 flex-1">
        <h1 className="text-[28px] font-semibold tracking-tight text-foreground leading-tight">
          What should we call you?
        </h1>
        <p className="mt-3 text-[15px] text-muted-foreground">
          Just a first name is fine.
        </p>

        <div className="mt-10">
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your first name"
            className="w-full rounded-xl bg-card border border-border px-5 py-4 text-[15px] focus:outline-none focus:border-accent focus:ring-amber transition"
          />

          <button
            type="button"
            disabled
            title="Photo upload coming soon"
            className="mt-6 w-full rounded-xl border border-dashed border-border bg-card/50 px-5 py-4 text-sm text-muted-foreground text-left cursor-not-allowed"
          >
            + Add a photo <span className="ml-2 text-xs">(optional — skip for now)</span>
          </button>

          {error && <p className="mt-4 text-sm text-miss">{error}</p>}
        </div>
      </div>

      <div className="px-6 pb-10 pt-4">
        <button
          onClick={save}
          disabled={loading || !name.trim()}
          className="w-full rounded-full bg-primary text-primary-foreground py-4 text-[16px] font-semibold hover:opacity-95 transition disabled:opacity-50"
        >
          {loading ? "One moment…" : "Let's go"}
        </button>
      </div>
    </Screen>
  );
}

/* -------------------------------------------------------------------------- */
/*  Shared header                                                             */
/* -------------------------------------------------------------------------- */

function Header({ onBack }: { onBack: () => void }) {
  return (
    <div className="px-4 pt-4 pb-2">
      <button
        onClick={onBack}
        aria-label="Back"
        className="h-10 w-10 rounded-full flex items-center justify-center hover:bg-muted transition text-foreground"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M19 12H5M12 19l-7-7 7-7" />
        </svg>
      </button>
    </div>
  );
}
