import Stripe from "stripe";

const secretKey = process.env.STRIPE_SECRET_KEY;

if (!secretKey) {
  throw new Error("STRIPE_SECRET_KEY is not set. Add it to .env.local.");
}

export const stripe = new Stripe(secretKey);

export const MEMBERSHIP_PRICE_USD = 20;

// Flat US insured-shipping charge in dollars, added to every piece checkout.
export const SHIPPING_FLAT_USD = 25;

// Piece checkouts add flat shipping and Stripe Tax (sales tax worked out from the buyer's
// shipping address). If Stripe Tax isn't set up on the account yet, Stripe rejects the
// request, so retry without it rather than blocking every purchase; shipping still applies.
export async function createPieceCheckoutSession(params: Stripe.Checkout.SessionCreateParams) {
  const withExtras: Stripe.Checkout.SessionCreateParams = {
    ...params,
    shipping_options: [
      {
        shipping_rate_data: {
          type: "fixed_amount",
          fixed_amount: { amount: SHIPPING_FLAT_USD * 100, currency: "usd" },
          display_name: "Insured shipping",
          tax_behavior: "exclusive",
          tax_code: "txcd_92010001",
        },
      },
    ],
    automatic_tax: { enabled: true },
  };

  try {
    return await stripe.checkout.sessions.create(withExtras);
  } catch (error) {
    if (
      error instanceof Stripe.errors.StripeInvalidRequestError &&
      /automatic tax|stripe tax/i.test(error.message)
    ) {
      console.warn("Stripe Tax isn't set up yet; checking out without tax:", error.message);
      const withoutTax = { ...withExtras };
      delete withoutTax.automatic_tax;
      return stripe.checkout.sessions.create(withoutTax);
    }
    throw error;
  }
}
