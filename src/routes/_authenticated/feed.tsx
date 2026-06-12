import { createFileRoute, Link } from "@tanstack/react-router";
import { BottomNav } from "@/components/BottomNav";

export const Route = createFileRoute("/_authenticated/feed")({
  head: () => ({ meta: [{ title: "Feed — Commit" }] }),
  component: () => (
    <div className="min-h-screen flex flex-col bg-background">
      <main className="flex-1 mx-auto w-full max-w-md px-5 pt-20 pb-8 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">Feed</h1>
        <p className="mt-3 text-muted-foreground">Coming soon.</p>
        <Link to="/home" className="mt-8 inline-block text-accent font-medium hover:underline">
          ← Back to Home
        </Link>
      </main>
      <BottomNav />
    </div>
  ),
});
