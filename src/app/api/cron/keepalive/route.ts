import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

// Daily ping so the free Supabase project is never idle long enough to auto-pause.
// Reads one row from lift_docs and returns nothing from it.
export async function GET() {
  try {
    const { error } = await getSupabaseAdmin().from("lift_docs").select("name").limit(1);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}
