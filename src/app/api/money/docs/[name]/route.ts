import { NextRequest, NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { sameOrigin } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

// settings, pantry, and one transactions doc per month (tx_2026_12).
const NAME = /^(settings|pantry|tx_\d{4}_(0[1-9]|1[0-2]))$/;
const MAX_BYTES = 400_000;

export async function PUT(req: NextRequest, ctx: { params: Promise<{ name: string }> }) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (!(await isAuthenticated())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { name } = await ctx.params;
  if (!NAME.test(name)) return NextResponse.json({ error: "Unknown doc" }, { status: 400 });
  const text = await req.text();
  if (text.length > MAX_BYTES) return NextResponse.json({ error: "Too large" }, { status: 413 });
  let body: { data?: unknown };
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Bad JSON" }, { status: 400 });
  }
  const d = body?.data;
  if (!d || typeof d !== "object" || Array.isArray(d)) return NextResponse.json({ error: "Bad data" }, { status: 400 });
  try {
    const updated_at = new Date().toISOString();
    const { error } = await getSupabaseAdmin().from("money_docs").upsert({ name, data: d, updated_at }, { onConflict: "name" });
    if (error) throw error;
    return NextResponse.json({ ok: true, updated_at });
  } catch {
    return NextResponse.json({ error: "Storage unavailable" }, { status: 503 });
  }
}
