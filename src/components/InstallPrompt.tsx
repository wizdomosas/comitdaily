import { useEffect, useState } from "react";

const VISIT_KEY = "commit.visits";
const DISMISSED_KEY = "commit.install.dismissed";
const CHECKIN_KEY = "commit.first.checkin";

type BIPEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

function isStandalone() {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (window.navigator as { standalone?: boolean }).standalone === true
  );
}

function isMobile() {
  if (typeof navigator === "undefined") return false;
  return /android|iphone|ipad|ipod/i.test(navigator.userAgent);
}

/** Call after a successful check-in to unlock the prompt earlier. */
export function markFirstCheckin() {
  try {
    localStorage.setItem(CHECKIN_KEY, "1");
    window.dispatchEvent(new Event("commit:install-eligible"));
  } catch {
    /* noop */
  }
}

export function InstallPrompt() {
  const [deferred, setDeferred] = useState<BIPEvent | null>(null);
  const [visible, setVisible] = useState(false);
  const [isIos, setIsIos] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (isStandalone()) return;
    if (localStorage.getItem(DISMISSED_KEY)) return;

    // Bump visit counter once per session
    if (!sessionStorage.getItem("commit.visit.counted")) {
      const n = Number(localStorage.getItem(VISIT_KEY) || "0") + 1;
      localStorage.setItem(VISIT_KEY, String(n));
      sessionStorage.setItem("commit.visit.counted", "1");
    }

    const visits = Number(localStorage.getItem(VISIT_KEY) || "0");
    const hasCheckedIn = !!localStorage.getItem(CHECKIN_KEY);
    const eligible = isMobile() && (visits >= 3 || hasCheckedIn);

    const ua = navigator.userAgent;
    const ios = /iphone|ipad|ipod/i.test(ua) && !/crios|fxios/i.test(ua);
    setIsIos(ios);

    const onBip = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BIPEvent);
      if (eligible) setVisible(true);
    };
    window.addEventListener("beforeinstallprompt", onBip);

    // iOS has no beforeinstallprompt — show manual instructions if eligible
    if (ios && eligible) setVisible(true);

    const onEligible = () => {
      const v = Number(localStorage.getItem(VISIT_KEY) || "0");
      const c = !!localStorage.getItem(CHECKIN_KEY);
      if (isMobile() && (v >= 3 || c) && !isStandalone()) setVisible(true);
    };
    window.addEventListener("commit:install-eligible", onEligible);

    return () => {
      window.removeEventListener("beforeinstallprompt", onBip);
      window.removeEventListener("commit:install-eligible", onEligible);
    };
  }, []);

  function dismiss() {
    try { localStorage.setItem(DISMISSED_KEY, String(Date.now())); } catch { /* noop */ }
    setVisible(false);
  }

  async function install() {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice.catch(() => null);
    setDeferred(null);
    dismiss();
  }

  if (!visible) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-50 px-4 pb-4 pointer-events-none">
      <div className="pointer-events-auto mx-auto max-w-md rounded-[16px] bg-card border border-border shadow-[var(--shadow-card)] p-5 animate-fade-in">
        <div className="flex items-start gap-3">
          <div className="h-11 w-11 rounded-[12px] bg-foreground text-background flex items-center justify-center text-lg font-semibold shrink-0">
            C
          </div>
          <div className="flex-1">
            <h3 className="text-[16px] font-semibold text-foreground tracking-tight">
              Keep Commit close
            </h3>
            <p className="mt-1 text-[13px] text-muted-foreground leading-relaxed">
              {isIos
                ? "Tap the Share icon, then \"Add to Home Screen\" for one-tap access every day."
                : "Add it to your home screen for one-tap access every day."}
            </p>
          </div>
        </div>
        <div className="mt-4 flex flex-col gap-2">
          {!isIos && (
            <button
              onClick={install}
              disabled={!deferred}
              className="w-full rounded-[12px] bg-accent text-accent-foreground py-3 text-[14px] font-semibold hover:opacity-95 active:scale-[0.99] transition disabled:opacity-50"
            >
              Add to Home Screen
            </button>
          )}
          <button
            onClick={dismiss}
            className="w-full text-[13px] text-muted-foreground hover:text-foreground py-2 transition"
          >
            Not now
          </button>
        </div>
      </div>
    </div>
  );
}
