import { createFileRoute, useNavigate, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/auth")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (data.user) throw redirect({ to: "/home" });
  },
  head: () => ({
    meta: [
      { title: "Sign in — Commit" },
      { name: "description", content: "Sign in to Commit." },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"signin" | "signup">("signup");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === "signup") {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: window.location.origin,
            data: { name },
          },
        });
        if (error) throw error;
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
      navigate({ to: "/home" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-background flex flex-col px-6 py-10">
      <div className="mx-auto w-full max-w-md flex-1 flex flex-col justify-center">
        <div className="text-center mb-12">
          <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-primary mb-6">
            <div className="h-6 w-6 rounded-full bg-accent" />
          </div>
          <h1 className="text-3xl font-semibold tracking-tight text-foreground">Commit</h1>
          <p className="mt-3 text-[15px] text-muted-foreground leading-relaxed">
            Two people. One daily habit.
            <br />A shared streak.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "signup" && (
            <Field
              label="Your name"
              value={name}
              onChange={setName}
              type="text"
              placeholder="What should we call you?"
              required
            />
          )}
          <Field
            label="Email"
            value={email}
            onChange={setEmail}
            type="email"
            placeholder="you@example.com"
            required
          />
          <Field
            label="Password"
            value={password}
            onChange={setPassword}
            type="password"
            placeholder="At least 8 characters"
            required
            minLength={8}
          />

          {error && (
            <p className="text-sm text-miss px-1">{error}</p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-primary text-primary-foreground py-4 text-[15px] font-medium hover:opacity-90 transition disabled:opacity-60"
          >
            {loading ? "One moment…" : mode === "signup" ? "Begin" : "Sign in"}
          </button>
        </form>

        <p className="mt-8 text-center text-sm text-muted-foreground">
          {mode === "signup" ? "Already have an account?" : "New to Commit?"}{" "}
          <button
            type="button"
            onClick={() => {
              setMode(mode === "signup" ? "signin" : "signup");
              setError(null);
            }}
            className="text-foreground font-medium underline-offset-4 hover:underline"
          >
            {mode === "signup" ? "Sign in" : "Create an account"}
          </button>
        </p>
      </div>

      <p className="mt-10 text-center text-xs text-muted-foreground">
        By continuing you agree to commit, gently, to showing up.
      </p>
    </main>
  );
}

function Field({
  label,
  value,
  onChange,
  ...rest
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange" | "value">) {
  return (
    <label className="block">
      <span className="block text-xs uppercase tracking-[0.14em] text-muted-foreground mb-2 px-1">
        {label}
      </span>
      <input
        {...rest}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-xl bg-card border border-border px-5 py-4 text-[15px] text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-accent focus:ring-amber transition"
      />
    </label>
  );
}
