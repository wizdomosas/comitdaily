import { createFileRoute, Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useEffect, useState } from "react";

export const Route = createFileRoute("/_authenticated/home")({
  head: () => ({
    meta: [{ title: "Home — Commit" }],
  }),
  component: HomePage,
});

type Commitment = {
  id: string;
  commitment_type: string;
  target_label: string;
  status: string;
  invite_token: string;
};

function HomePage() {
  const [commitments, setCommitments] = useState<Commitment[] | null>(null);

  useEffect(() => {
    supabase
      .from("commitments")
      .select("id, commitment_type, target_label, status, invite_token")
      .order("created_at", { ascending: false })
      .then(({ data }) => setCommitments(data ?? []));
  }, []);

  if (commitments === null) {
    return <Shell><p className="text-muted-foreground text-sm">Loading…</p></Shell>;
  }

  if (commitments.length === 0) {
    return (
      <Shell>
        <div className="text-center py-16">
          <h1 className="text-2xl font-semibold tracking-tight">Welcome.</h1>
          <p className="mt-3 text-muted-foreground leading-relaxed">
            Start by setting a commitment.
            <br />Invite one person to share it with you.
          </p>
          <Link
            to="/onboarding"
            className="mt-8 inline-flex items-center justify-center rounded-xl bg-primary text-primary-foreground px-6 py-4 text-[15px] font-medium hover:opacity-90 transition"
          >
            Set your commitment
          </Link>
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <h1 className="text-2xl font-semibold tracking-tight mb-6">Your commitments</h1>
      <div className="space-y-4">
        {commitments.map((c) => (
          <div key={c.id} className="rounded-2xl bg-card border border-border p-6 shadow-soft">
            <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">{c.status.replace("_", " ")}</p>
            <h2 className="mt-1 text-lg font-semibold">{c.commitment_type.replace(/_/g, " ")}</h2>
            <p className="text-sm text-muted-foreground mt-1">{c.target_label}</p>
            {c.status === "pending_partner" && (
              <p className="mt-4 text-sm text-foreground/80">
                Invite link:{" "}
                <span className="font-mono text-xs bg-muted px-2 py-1 rounded">
                  /invite/{c.invite_token}
                </span>
              </p>
            )}
          </div>
        ))}
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-background px-6 py-10 max-w-md mx-auto">
      {children}
    </main>
  );
}
