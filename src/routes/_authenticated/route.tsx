import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { ensureServiceWorker, captureTimezone, notificationPermission, pushSupported } from "@/lib/push";
import { OfflineBanner } from "@/components/OfflineBanner";
import { InstallPrompt } from "@/components/InstallPrompt";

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
    captureTimezone();
    // Register SW for push if granted, otherwise still register for offline caching.
    if (pushSupported()) {
      if (notificationPermission() === "granted") ensureServiceWorker();
      else if ("serviceWorker" in navigator) {
        navigator.serviceWorker.register("/sw.js").catch(() => {});
      }
    }
  }, []);
  return (
    <>
      <OfflineBanner />
      <Outlet />
      <InstallPrompt />
    </>
  );
}
