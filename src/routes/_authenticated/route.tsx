import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { ensureServiceWorker, captureTimezone, notificationPermission } from "@/lib/push";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    return { user: data.user };
  },
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  useEffect(() => {
    // Always keep timezone fresh + ensure SW is registered if permission was granted.
    captureTimezone();
    if (notificationPermission() === "granted") ensureServiceWorker();
  }, []);
  return <Outlet />;
}
