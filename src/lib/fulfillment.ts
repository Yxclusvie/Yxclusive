import type Stripe from "stripe";
import type { SupabaseClient } from "@supabase/supabase-js";

// Shared by the success pages (buyer's browser) and the Stripe webhook (server to
// server). Either may run first, or both at once, so every write here is safe to repeat.

export function productIdsFromSession(session: Stripe.Checkout.Session) {
  const metadata = session.metadata ?? {};
  return (metadata.productIds ?? metadata.productId ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
}

// Records one order row per piece. Rows already recorded for this checkout are left
// alone (unique on session + product), so a repeat run adds nothing.
export async function recordPieceOrders(
  db: SupabaseClient,
  session: Stripe.Checkout.Session,
  userId: string,
  productIds: string[],
) {
  if (productIds.length === 0) return;

  const shipping = session.collected_information?.shipping_details;
  const paymentIntentId =
    typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;

  const { data: priced } = await db.from("products").select("id, price").in("id", productIds);
  const priceById = new Map((priced ?? []).map((row) => [row.id as string, row.price as number]));

  const { error } = await db.from("orders").upsert(
    productIds.map((productId) => ({
      product_id: productId,
      user_id: userId,
      price:
        priceById.get(productId) ??
        Math.round((session.amount_total ?? 0) / 100 / productIds.length),
      shipping_name: shipping?.name ?? null,
      shipping_address: shipping?.address ?? null,
      stripe_checkout_session_id: session.id,
      stripe_payment_intent_id: paymentIntentId ?? null,
    })),
    { onConflict: "stripe_checkout_session_id,product_id", ignoreDuplicates: true },
  );

  if (error) throw new Error(`Failed to record order: ${error.message}`);
}

// Needs a client that can update profiles (the service-role client once migration
// 0013 has run). A blocked update matches zero rows without an error, so check one changed.
export async function grantMembership(
  db: SupabaseClient,
  userId: string,
  session: Stripe.Checkout.Session,
) {
  const stripeCustomerId =
    typeof session.customer === "string" ? session.customer : session.customer?.id;
  const stripeSubscriptionId =
    typeof session.subscription === "string" ? session.subscription : session.subscription?.id;

  const { data: updated, error } = await db
    .from("profiles")
    .update({
      is_member: true,
      stripe_customer_id: stripeCustomerId,
      stripe_subscription_id: stripeSubscriptionId,
    })
    .eq("id", userId)
    .select("id");

  if (error || !updated || updated.length === 0) {
    throw new Error(
      `Failed to activate membership: ${error?.message ?? "no profile row was updated"}`,
    );
  }
}

// Stripe keeps retrying a failed renewal while the subscription is past_due, so the
// member keeps access then; it ends once Stripe gives up or the member cancels.
const MEMBER_STATUSES: Stripe.Subscription.Status[] = ["active", "trialing", "past_due"];

export async function syncMembershipFromSubscription(
  db: SupabaseClient,
  subscription: Stripe.Subscription,
) {
  const { error } = await db
    .from("profiles")
    .update({ is_member: MEMBER_STATUSES.includes(subscription.status) })
    .eq("stripe_subscription_id", subscription.id);

  if (error) throw new Error(`Failed to update membership: ${error.message}`);
}
