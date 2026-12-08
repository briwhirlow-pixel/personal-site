import { NextRequest, NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/admin-auth";
import { rateLimit, clientIp, sameOrigin } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Reads a receipt or a grocery item photo and returns structured JSON.
// Needs ANTHROPIC_API_KEY. Without it the app asks you to type the details instead.

const CATS = "groceries, gas, dining, transport, shopping, home, health, fitness, bills, subscriptions, entertainment, personal, other";

const RECEIPT = `Read this photo of a receipt. Reply with ONLY one JSON object, no other text:
{"store":string,"date":"YYYY-MM-DD"|null,"total":number (final amount charged, including tax and tip),"tax":number|null,"category":one of [${CATS}] (what the whole purchase mostly was),"lines":[{"n":string (plain product or service name, expand abbreviations if obvious),"q":number,"p":number (line total in dollars),"c":one of [${CATS}]}]}
Rules: a gas station receipt is category "gas" and its fuel line is category "gas" (a drink or snack bought there is its own line with its own category). Skip tax, bag fees, payment and change lines in "lines". If the lines cannot be read, return an empty "lines" array and still return store, date and total. Use null only for what you truly cannot read.`;

const ITEM = `Read this photo of a grocery product. Reply with ONLY one JSON object, no other text:
{"name":string (plain name, like "Navel oranges" or "Greek yogurt, plain"),"brand":string,"size":string (like "3 lb bag" or "32 oz"),"price":number|null (only if a price tag or sticker is visible),"category":"groceries"}`;

const PROMPTS: Record<string, string> = { receipt: RECEIPT, item: ITEM };

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (!(await isAuthenticated())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!rateLimit("money-scan:" + clientIp(req), 40, 60_000)) {
    return NextResponse.json({ error: "Too many scans, wait a minute" }, { status: 429 });
  }
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return NextResponse.json({ error: "no_key" }, { status: 503 });

  let body: { kind?: string; image?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Bad JSON" }, { status: 400 });
  }
  const prompt = body.kind ? PROMPTS[body.kind] : undefined;
  const img = typeof body.image === "string" ? body.image.replace(/^data:image\/jpeg;base64,/, "") : "";
  if (!prompt || !img || img.length > 3_000_000 || !/^[A-Za-z0-9+/=]+$/.test(img)) {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }

  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
        max_tokens: 2500,
        messages: [
          {
            role: "user",
            content: [
              { type: "image", source: { type: "base64", media_type: "image/jpeg", data: img } },
              { type: "text", text: prompt },
            ],
          },
        ],
      }),
    });
    if (!r.ok) {
      console.error("money scan upstream status", r.status);
      return NextResponse.json({ error: "ai_failed", status: r.status }, { status: 502 });
    }
    const j = (await r.json()) as { content?: { type: string; text?: string }[] };
    const text = (j.content || []).filter((c) => c.type === "text").map((c) => c.text || "").join("");
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) return NextResponse.json({ error: "unreadable" }, { status: 422 });
    return NextResponse.json({ ok: true, data: JSON.parse(m[0]) });
  } catch {
    return NextResponse.json({ error: "unreadable" }, { status: 422 });
  }
}
