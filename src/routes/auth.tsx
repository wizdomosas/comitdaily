import { createFileRoute, useNavigate, redirect } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/auth")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (data.user) {
      // If profile name is set, send home; otherwise let the profile step handle it.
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

type Screen = "welcome" | "phone" | "otp" | "profile";

const COUNTRIES: { code: string; dial: string; flag: string; name: string }[] = [
  { code: "NG", dial: "+234", flag: "🇳🇬", name: "Nigeria" },
  { code: "US", dial: "+1", flag: "🇺🇸", name: "United States" },
  { code: "GB", dial: "+44", flag: "🇬🇧", name: "United Kingdom" },
  { code: "KE", dial: "+254", flag: "🇰🇪", name: "Kenya" },
  { code: "GH", dial: "+233", flag: "🇬🇭", name: "Ghana" },
  { code: "ZA", dial: "+27", flag: "🇿🇦", name: "South Africa" },
  { code: "CA", dial: "+1", flag: "🇨🇦", name: "Canada" },
  { code: "IN", dial: "+91", flag: "🇮🇳", name: "India" },
];

function AuthPage() {
  const navigate = useNavigate();
  const [screen, setScreen] = useState<Screen>("welcome");
  const [country, setCountry] = useState(COUNTRIES[0]);
  const [phone, setPhone] = useState("");
  const fullPhone = `${country.dial}${phone.replace(/\D/g, "")}`;

  async function handleVerified() {
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) return;
    const { data: profile } = await supabase
      .from("profiles")
      .select("name")
      .eq("id", userData.user.id)
      .maybeSingle();
    if (profile?.name) {
      navigate({ to: "/home" });
    } else {
      setScreen("profile");
    }
  }

  return (
    <div className="relative min-h-screen bg-background overflow-hidden">
      <BackgroundPattern />
      <div className="relative z-10 mx-auto w-full max-w-md min-h-screen flex flex-col">
        {screen === "welcome" && (
          <Welcome onStart={() => setScreen("phone")} onSignIn={() => setScreen("phone")} />
        )}
        {screen === "phone" && (
          <PhoneStep
            country={country}
            setCountry={setCountry}
            phone={phone}
            setPhone={setPhone}
            onBack={() => setScreen("welcome")}
            onSent={() => setScreen("otp")}
            fullPhone={fullPhone}
          />
        )}
        {screen === "otp" && (
          <OtpStep
            fullPhone={fullPhone}
            onBack={() => setScreen("phone")}
            onVerified={handleVerified}
          />
        )}
        {screen === "profile" && (
          <ProfileStep onDone={() => navigate({ to: "/onboarding" })} />
        )}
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

/* -------------------------------------------------------------------------- */
/*  Screen transition wrapper                                                 */
/* -------------------------------------------------------------------------- */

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
/*  Phone entry                                                               */
/* -------------------------------------------------------------------------- */

function PhoneStep({
  country, setCountry, phone, setPhone, onBack, onSent, fullPhone,
}: {
  country: typeof COUNTRIES[number];
  setCountry: (c: typeof COUNTRIES[number]) => void;
  phone: string;
  setPhone: (v: string) => void;
  onBack: () => void;
  onSent: () => void;
  fullPhone: string;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setError(null);
    if (phone.replace(/\D/g, "").length < 6) {
      setError("Enter a valid phone number");
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.signInWithOtp({ phone: fullPhone });
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    onSent();
  }

  return (
    <Screen>
      <Header onBack={onBack} />
      <div className="px-6 flex-1">
        <h1 className="text-[28px] font-semibold tracking-tight text-foreground leading-tight">
          What's your number?
        </h1>
        <p className="mt-3 text-[15px] text-muted-foreground">
          We'll send you a one-time code.
        </p>

        <div className="mt-10">
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              className="flex items-center gap-2 rounded-xl bg-card border border-border px-4 py-4 text-[15px] hover:border-foreground/30 transition"
            >
              <span className="text-xl leading-none">{country.flag}</span>
              <span className="font-medium">{country.dial}</span>
              <span className="text-muted-foreground">▾</span>
            </button>
            <input
              type="tel"
              inputMode="numeric"
              autoFocus
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="803 123 4567"
              className="flex-1 rounded-xl bg-card border border-border px-5 py-4 text-[15px] focus:outline-none focus:border-accent focus:ring-amber transition"
            />
          </div>

          {open && (
            <div className="mt-3 rounded-xl bg-card border border-border max-h-64 overflow-y-auto animate-fade-in">
              {COUNTRIES.map((c) => (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => { setCountry(c); setOpen(false); }}
                  className="w-full flex items-center gap-3 px-4 py-3 text-left text-[15px] hover:bg-muted transition"
                >
                  <span className="text-xl">{c.flag}</span>
                  <span className="flex-1">{c.name}</span>
                  <span className="text-muted-foreground">{c.dial}</span>
                </button>
              ))}
            </div>
          )}

          {error && <p className="mt-4 text-sm text-miss">{error}</p>}
        </div>
      </div>

      <div className="px-6 pb-10 pt-4">
        <button
          onClick={send}
          disabled={loading}
          className="w-full rounded-full bg-primary text-primary-foreground py-4 text-[16px] font-semibold hover:opacity-95 transition disabled:opacity-60"
        >
          {loading ? "Sending…" : "Send Code"}
        </button>
      </div>
    </Screen>
  );
}

/* -------------------------------------------------------------------------- */
/*  OTP                                                                       */
/* -------------------------------------------------------------------------- */

function OtpStep({
  fullPhone, onBack, onVerified,
}: { fullPhone: string; onBack: () => void; onVerified: () => void }) {
  const [digits, setDigits] = useState<string[]>(Array(6).fill(""));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [countdown, setCountdown] = useState(60);
  const [resending, setResending] = useState(false);
  const refs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    refs.current[0]?.focus();
  }, []);

  useEffect(() => {
    if (countdown <= 0) return;
    const t = setInterval(() => setCountdown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(t);
  }, [countdown]);

  function setDigit(i: number, v: string) {
    const clean = v.replace(/\D/g, "").slice(-1);
    const next = [...digits];
    next[i] = clean;
    setDigits(next);
    if (clean && i < 5) refs.current[i + 1]?.focus();
    if (next.every((d) => d !== "") && next.join("").length === 6) {
      void verify(next.join(""));
    }
  }

  function handleKey(i: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace" && !digits[i] && i > 0) refs.current[i - 1]?.focus();
  }

  function handlePaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const text = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!text) return;
    e.preventDefault();
    const next = text.split("").concat(Array(6).fill("")).slice(0, 6);
    setDigits(next);
    const target = Math.min(text.length, 5);
    refs.current[target]?.focus();
    if (text.length === 6) void verify(text);
  }

  async function verify(token: string) {
    setLoading(true);
    setError(null);
    const { error } = await supabase.auth.verifyOtp({ phone: fullPhone, token, type: "sms" });
    setLoading(false);
    if (error) {
      setError(error.message);
      setDigits(Array(6).fill(""));
      refs.current[0]?.focus();
      return;
    }
    onVerified();
  }

  async function resend() {
    if (countdown > 0) return;
    setResending(true);
    setError(null);
    const { error } = await supabase.auth.signInWithOtp({ phone: fullPhone });
    setResending(false);
    if (error) {
      setError(error.message);
      return;
    }
    setCountdown(60);
  }

  return (
    <Screen>
      <Header onBack={onBack} />
      <div className="px-6 flex-1">
        <h1 className="text-[28px] font-semibold tracking-tight text-foreground leading-tight">
          Enter your code
        </h1>
        <p className="mt-3 text-[15px] text-muted-foreground">
          Sent to <span className="text-foreground font-medium">{fullPhone}</span>
        </p>

        <div className="mt-10 flex justify-between gap-2">
          {digits.map((d, i) => (
            <input
              key={i}
              ref={(el) => { refs.current[i] = el; }}
              value={d}
              onChange={(e) => setDigit(i, e.target.value)}
              onKeyDown={(e) => handleKey(i, e)}
              onPaste={handlePaste}
              inputMode="numeric"
              maxLength={1}
              className="w-12 h-14 sm:w-14 sm:h-16 text-center text-2xl font-semibold rounded-xl bg-card border border-border focus:outline-none focus:border-accent focus:ring-amber transition"
            />
          ))}
        </div>

        {error && <p className="mt-5 text-sm text-miss">{error}</p>}
        {loading && <p className="mt-5 text-sm text-muted-foreground">Verifying…</p>}

        <div className="mt-8 text-sm text-muted-foreground text-center">
          {countdown > 0 ? (
            <>Resend code in {countdown}s</>
          ) : (
            <button
              type="button"
              onClick={resend}
              disabled={resending}
              className="text-foreground font-medium underline-offset-4 hover:underline disabled:opacity-60"
            >
              {resending ? "Sending…" : "Resend code"}
            </button>
          )}
        </div>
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
/*  Shared header (back arrow)                                                */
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
