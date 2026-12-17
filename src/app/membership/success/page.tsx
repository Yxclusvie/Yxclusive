import { redirect } from "next/navigation";
import { stripe } from "@/lib/stripe";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, hasAdminClient } from "@/lib/supabase/admin";
import { grantMembership } from "@/lib/fulfillment";
import { SuccessClient } from "./success-client";

export default async function MembershipSuccessPage({
  searchParams,
}: {
  searchParams: Promise<{ session_id?: string }>;
}) {
  const { session_id: sessionId } = await searchParams;
  if (!sessionId) redirect("/membership");

  const session = await stripe.checkout.sessions.retrieve(sessionId).catch(() => null);

  if (!session || session.payment_status !== "paid") {
    redirect("/membership");
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/membership");

  // Only the account that started this checkout may claim its membership.
  if (session.metadata?.userId !== user.id) redirect("/membership");

  // Membership is granted with the server-side key, after the paid Stripe session is
  // verified above. Until that key is configured this falls back to the user's own
  // session, which only works while clients can still edit is_member (migration 0013
  // removes that, so the key must be in place before it runs).
  const db = hasAdminClient() ? createAdminClient() : supabase;

  // If this throws, payment succeeded but membership isn't active, so don't show success.
  await grantMembership(db, user.id, session);

  const name = (session.metadata?.name || "").trim() || user.email || "Yxmember";

  return <SuccessClient name={name} />;
}
