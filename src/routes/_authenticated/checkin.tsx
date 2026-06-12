import { createFileRoute } from "@tanstack/react-router";
import { CheckinFlow } from "@/components/CheckinFlow";

export const Route = createFileRoute("/_authenticated/checkin")({
  head: () => ({ meta: [{ title: "Check-in — Commit" }] }),
  component: CheckinPage,
});

function CheckinPage() {
  return <CheckinFlow />;
}
