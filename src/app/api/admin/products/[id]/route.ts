import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, isAdmin } = await requireAdmin();
  if (!isAdmin) return NextResponse.json({ error: "Not authorized." }, { status: 403 });

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  // The full edit form always sends name/maker/images together; a quick
  // status toggle (sold/hidden) from the product list sends just that field.
  const isFullEdit = "name" in body;
  if (isFullEdit && (!body.name || !body.maker || !Array.isArray(body.images) || body.images.length === 0)) {
    return NextResponse.json({ error: "Missing required fields." }, { status: 400 });
  }

  const fields: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (isFullEdit) {
    fields.name = body.name;
    fields.maker = body.maker;
    fields.category = body.category;
    fields.era = body.era || null;
    fields.condition = body.condition;
    fields.size = body.size || null;
    fields.price = Math.round(Number(body.price) || 0);
    fields.est_retail = Math.round(Number(body.estRetail) || 0);
    fields.description = body.description || null;
    fields.provenance = body.provenance || null;
  }
  if (typeof body.sold === "boolean") fields.sold = body.sold;
  if (typeof body.hidden === "boolean") fields.hidden = body.hidden;
  if (typeof body.membersOnly === "boolean") fields.members_only = body.membersOnly;

  const { error } = await supabase.from("products").update(fields).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  if (Array.isArray(body.images)) {
    const { error: deleteImagesError } = await supabase
      .from("product_images")
      .delete()
      .eq("product_id", id);
    if (deleteImagesError) {
      return NextResponse.json({ error: deleteImagesError.message }, { status: 500 });
    }

    const { error: imagesError } = await supabase.from("product_images").insert(
      body.images.map((image: { url: string; aspect: number }, index: number) => ({
        product_id: id,
        url: image.url,
        aspect: image.aspect,
        position: index,
      })),
    );
    if (imagesError) return NextResponse.json({ error: imagesError.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, isAdmin } = await requireAdmin();
  if (!isAdmin) return NextResponse.json({ error: "Not authorized." }, { status: 403 });

  const { error } = await supabase.from("products").delete().eq("id", id);
  if (error) {
    // 23503: foreign key violation. Orders reference the product, so the
    // database keeps it to preserve order history.
    if (error.code === "23503") {
      return NextResponse.json(
        { error: "This piece has orders, so it can't be deleted. Hide it or mark it sold instead." },
        { status: 409 },
      );
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
