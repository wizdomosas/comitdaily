import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const tokenSchema = z.object({ token: z.string().min(1) });

export type InviteData = {
  status: "valid" | "expired" | "not_found";
  commitment?: {
    id: string;
    category: string;
    commitment_type: string;
    target_label: string;
    created_at: string;
    started_at: string | null;
  };
  inviter?: {
    id: string;
    name: string | null;
    avatar_url: string | null;
  };
};

// Public — safe projection only
export const getInviteByToken = createServerFn({ method: "GET" })
  .inputValidator((data) => tokenSchema.parse(data))
  .handler(async ({ data }): Promise<InviteData> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: commitment } = await supabaseAdmin
      .from("commitments")
      .select("id, category, commitment_type, target_label, status, partner_id, created_by, created_at, started_at")
      .eq("invite_token", data.token)
      .maybeSingle();

    if (!commitment) return { status: "not_found" };
    if (commitment.status !== "pending_partner" || commitment.partner_id) {
      return { status: "expired" };
    }

    const { data: inviter } = await supabaseAdmin
      .from("profiles")
      .select("id, name, avatar_url")
      .eq("id", commitment.created_by)
      .maybeSingle();

    return {
      status: "valid",
      commitment: {
        id: commitment.id,
        category: commitment.category,
        commitment_type: commitment.commitment_type,
        target_label: commitment.target_label,
        created_at: commitment.created_at,
        started_at: commitment.started_at,
      },
      inviter: inviter
        ? { id: inviter.id, name: inviter.name, avatar_url: inviter.avatar_url }
        : { id: commitment.created_by, name: null, avatar_url: null },
    };
  });

export const acceptInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => tokenSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: commitment, error: fetchErr } = await supabase
      .from("commitments")
      .select("id, status, created_by, partner_id, commitment_type")
      .eq("invite_token", data.token)
      .maybeSingle();

    if (fetchErr) throw new Error(fetchErr.message);
    if (!commitment) throw new Error("Invitation not found");
    if (commitment.created_by === userId) {
      throw new Error("You can't accept your own invite");
    }
    if (commitment.partner_id || commitment.status !== "pending_partner") {
      throw new Error("This invitation has already been accepted");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const startedAt = new Date().toISOString();

    const { error: updErr } = await supabaseAdmin
      .from("commitments")
      .update({
        partner_id: userId,
        status: "active",
        started_at: startedAt,
      })
      .eq("id", commitment.id);
    if (updErr) throw new Error(updErr.message);

    await supabaseAdmin.from("activity_feed").insert({
      commitment_id: commitment.id,
      user_id: userId,
      event_type: "partner_joined",
      message: "Your partner joined the commitment.",
    });

    return { ok: true as const, commitmentId: commitment.id };
  });
