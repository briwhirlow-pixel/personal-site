import { NextRequest, NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/admin-auth";
import { rateLimit, clientIp } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Reads a photo of a food label, a supplement label or a receipt and returns structured JSON.
// Needs ANTHROPIC_API_KEY in the environment. Without it the app falls back to typing the details in.

const FOOD = `Read this photo of a packaged food or grocery product. Reply with ONLY one JSON object, no other text:
{"name":string,"brand":string,"serving":string (for example "1 cup (30g)"),"kcal":number,"protein":number,"carbs":number,"fat":number,"price":number|null (only if a shelf tag or price sticker is visible),"role":"protein"|"carb"|"fat"|"veg"|"fruit"|"dairy"|"snack"|"drink"|"other"}
Numbers are per ONE serving as printed on the nutrition label. Use 0 for a value that is printed as zero. Use null only when you truly cannot read it. If the photo shows a whole food with no label (like an apple or a chicken breast), estimate for a typical serving and set "brand" to "estimate".`;

const SUPP = `Read this photo of a supplement or vitamin label. Reply with ONLY one JSON object, no other text:
{"name":string,"brand":string,"serving":string (for example "1 capsule" or "1 scoop (5g)"),"servingsPerContainer":number|null,"kind":"vitamin"|"mineral"|"creatine"|"collagen"|"electrolyte"|"omega3"|"probiotic"|"herbal"|"protein"|"other","actives":[{"n":string,"a":number,"u":"mg"|"mcg"|"g"|"IU"|"CFU"}],"price":number|null}
List every active ingredient with the amount PER SERVING exactly as printed. Do not invent amounts you cannot read; leave an ingredient out instead.`;

const RECEIPT = `Read this grocery receipt. Reply with ONLY one JSON object, no other text:
{"store":"Aldi"|"Trader Joe's"|"Sam's Club"|"Other","date":"YYYY-MM-DD"|null,"total":number|null,"lines":[{"n":string (plain product name, expand abbreviations if obvious),"qty":number,"price":number (line total in dollars)}]}
Skip tax, bag fees, and payment lines in "lines". "total" is the final amount charged including tax.`;

const PROMPTS: Record<string, string> = { food: FOOD, supp: SUPP, receipt: RECEIPT };

export async function POST(req: NextRequest) {
  if (!(await isAuthenticated())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!rateLimit("lift-scan:" + clientIp(req), 40, 60_000)) {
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
        max_tokens: 1500,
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
      console.error("scan upstream", r.status);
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
