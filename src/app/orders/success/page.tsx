import { redirect } from "next/navigation";
import { stripe } from "@/lib/stripe";
import { createClient } from "@/lib/supabase/server";
import { productIdsFromSession, recordPieceOrders } from "@/lib/fulfillment";
import { SuccessClient } from "./success-client";

export default async function OrderSuccessPage({
  searchParams,
}: {
  searchParams: Promise<{ session_id?: string }>;
}) {
  const { session_id: sessionId } = await searchParams;
  if (!sessionId) redirect("/pieces");

  const session = await stripe.checkout.sessions.retrieve(sessionId).catch(() => null);

  if (!session || session.payment_status !== "paid") {
    redirect("/pieces");
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/pieces");

  // Only the account that started this checkout may record its order.
  if (session.metadata?.userId !== user.id) redirect("/pieces");

  const productIds = productIdsFromSession(session);
  if (productIds.length === 0) redirect("/pieces");

  // The Stripe webhook records the same order too; whichever runs second adds nothing.
  // If this throws, payment succeeded but the order isn't saved, so don't show success.
  await recordPieceOrders(supabase, session, user.id, productIds);

  const { error: soldError } = await supabase.rpc("mark_products_sold", {
    product_ids: productIds,
  });

  if (soldError) {
    throw new Error(`Failed to mark product sold: ${soldError.message}`);
  }

  const { data: products } = await supabase
    .from("products")
    .select("name")
    .in("id", productIds);

  const names = (products ?? []).map((row) => row.name as string);
  const label =
    names.length === 0
      ? "your piece"
      : names.length === 1
        ? names[0]
        : `${names.length} pieces`;

  return <SuccessClient name={label} />;
}
