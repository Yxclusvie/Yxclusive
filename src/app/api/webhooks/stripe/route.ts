import { NextRequest, NextResponse } from "next/server";
import type Stripe from "stripe";
import { stripe } from "@/lib/stripe";
import { createAdminClient, hasAdminClient } from "@/lib/supabase/admin";
import {
  grantMembership,
  productIdsFromSession,
  recordPieceOrders,
  syncMembershipFromSubscription,
} from "@/lib/fulfillment";

// Stripe calls this server to server after a payment, so orders, sold pieces and
// memberships are saved even if the buyer closes the tab before the success page.
// Subscribe the endpoint to: checkout.session.completed,
// checkout.session.async_payment_succeeded, customer.subscription.updated and
// customer.subscription.deleted.

async function fulfillCheckout(session: Stripe.Checkout.Session) {
  if (session.payment_status !== "paid") return; // async payment still pending

  const userId = session.metadata?.userId;
  if (!userId) return; // not a checkout this site started

  const db = createAdminClient();

  if (session.mode === "subscription") {
    await grantMembership(db, userId, session);
    return;
  }

  const productIds = productIdsFromSession(session);
  if (productIds.length === 0) return;

  await recordPieceOrders(db, session, userId, productIds);

  const { error } = await db.from("products").update({ sold: true }).in("id", productIds);
  if (error) throw new Error(`Failed to mark pieces sold: ${error.message}`);
}

export async function POST(request: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!secret || !hasAdminClient()) {
    console.error("Stripe webhook needs STRIPE_WEBHOOK_SECRET and SUPABASE_SERVICE_ROLE_KEY.");
    return NextResponse.json({ error: "Webhook not configured." }, { status: 500 });
  }

  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "Missing signature." }, { status: 400 });
  }

  // The signature covers the exact bytes Stripe sent, so read the raw body.
  const body = await request.text();

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, signature, secret);
  } catch {
    return NextResponse.json({ error: "Invalid signature." }, { status: 400 });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded":
        await fulfillCheckout(event.data.object);
        break;
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
        await syncMembershipFromSubscription(createAdminClient(), event.data.object);
        break;
    }
  } catch (error) {
    // A 500 makes Stripe retry the event later; every step is safe to repeat.
    console.error(`Stripe webhook ${event.type} (${event.id}) failed:`, error);
    return NextResponse.json({ error: "Processing failed." }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
