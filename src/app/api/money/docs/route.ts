import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

// Returns every money doc: { docs: { [name]: { data, updated_at } } }
export async function GET() {
  if (!(await isAuthenticated())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const { data, error } = await getSupabaseAdmin().from("money_docs").select("name,data,updated_at");
    if (error) throw error;
    const docs: Record<string, { data: unknown; updated_at: string }> = {};
    for (const r of data ?? []) docs[r.name as string] = { data: r.data, updated_at: r.updated_at as string };
    return NextResponse.json({ docs }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Storage unavailable" }, { status: 503 });
  }
}
