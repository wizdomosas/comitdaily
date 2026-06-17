import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { BottomNav } from "@/components/BottomNav";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";

export const Route = createFileRoute("/_authenticated/profile")({
  head: () => ({ meta: [{ title: "Profile — Commit" }] }),
  component: ProfilePage,
});

function ProfilePage() {
  const navigate = useNavigate();
  const qc = useQueryClient();

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <main className="flex-1 mx-auto w-full max-w-md px-5 pt-12 pb-8">
        <h1 className="text-2xl font-semibold tracking-tight">Profile</h1>
        <p className="mt-3 text-muted-foreground leading-relaxed">
          More settings are on the way — notification times, partner pacing,
          and the rhythms that work for you.
        </p>
        <div className="mt-10 space-y-3">
          <Link
            to="/home"
            role="button"
            className="flex items-center justify-center min-h-[48px] rounded-[12px] bg-card border border-border shadow-[var(--shadow-soft)] py-4 text-[15px] font-medium hover:border-foreground/30 transition"
          >
            ← Back to Home
          </Link>
          <button
            onClick={signOut}
            className="w-full min-h-[48px] rounded-[12px] bg-card border border-border shadow-[var(--shadow-soft)] py-4 text-[15px] font-medium text-miss hover:border-miss/30 transition"
          >
            Sign out
          </button>
        </div>
      </main>
      <BottomNav />
    </div>
  );
}
