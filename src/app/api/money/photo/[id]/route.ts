import { NextRequest, NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { sameOrigin } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

const ID = /^[a-z0-9]{6,40}$/;
const MAX_CHARS = 600_000; // base64 text of a resized JPEG
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  if (!(await isAuthenticated())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  if (!ID.test(id)) return NextResponse.json({ error: "Bad id" }, { status: 400 });
  try {
    const { data, error } = await getSupabaseAdmin().from("money_photos").select("data").eq("id", id).maybeSingle();
    if (error) throw error;
    if (!data) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return new NextResponse(Buffer.from(data.data as string, "base64"), {
      headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" },
    });
  } catch {
    return NextResponse.json({ error: "Storage unavailable" }, { status: 503 });
  }
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (!(await isAuthenticated())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  if (!ID.test(id)) return NextResponse.json({ error: "Bad id" }, { status: 400 });
  const text = await req.text();
  if (text.length > MAX_CHARS + 200) return NextResponse.json({ error: "Too large" }, { status: 413 });
  let body: { data?: unknown };
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Bad JSON" }, { status: 400 });
  }
  const d = typeof body.data === "string" ? body.data.replace(/^data:image\/jpeg;base64,/, "") : "";
  if (!d || d.length > MAX_CHARS || !/^[A-Za-z0-9+/=]+$/.test(d)) return NextResponse.json({ error: "Bad image" }, { status: 400 });
  try {
    const { error } = await getSupabaseAdmin().from("money_photos").upsert({ id, data: d }, { onConflict: "id" });
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Storage unavailable" }, { status: 503 });
  }
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (!(await isAuthenticated())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  if (!ID.test(id)) return NextResponse.json({ error: "Bad id" }, { status: 400 });
  try {
    const { error } = await getSupabaseAdmin().from("money_photos").delete().eq("id", id);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Storage unavailable" }, { status: 503 });
  }
}
