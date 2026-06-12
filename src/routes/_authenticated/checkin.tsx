import { createFileRoute, Link } from "@tanstack/react-router";
import { BottomNav } from "@/components/BottomNav";

export const Route = createFileRoute("/_authenticated/checkin")({
  head: () => ({ meta: [{ title: "Check-in — Commit" }] }),
  component: () => <StubPage title="Check-in" />,
});

function StubPage({ title }: { title: string }) {
  return (
    <div className="min-h-screen flex flex-col bg-background">
      <main className="flex-1 mx-auto w-full max-w-md px-5 pt-20 pb-8 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-3 text-muted-foreground">Coming soon.</p>
        <Link to="/home" className="mt-8 inline-block text-accent font-medium hover:underline">
          ← Back to Home
        </Link>
      </main>
      <BottomNav />
    </div>
  );
}
