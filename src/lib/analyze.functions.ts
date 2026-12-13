import { createServerFn } from "@tanstack/react-start";

type AnalyzeInput = {
  imageDataUrl: string; // data:image/...;base64,...
  location?: { lat: number; lng: number; address?: string } | null;
  mediaKind: "photo" | "video";
};

type Report = {
  summary: string;
  severity: "low" | "medium" | "high";
  categories: string[];
  issues: { title: string; description: string; category: string; severity: string }[];
  recommendations: string[];
};

export const analyzeMedia = createServerFn({ method: "POST" })
  .inputValidator((input: AnalyzeInput) => {
    if (!input?.imageDataUrl?.startsWith("data:image/")) {
      throw new Error("imageDataUrl must be a data URL");
    }
    return input;
  })
  .handler(async ({ data }): Promise<Report> => {
    const key = process.env.LOVABLE_API_KEY;
    if (!key) throw new Error("Missing LOVABLE_API_KEY");

    const locText = data.location
      ? `Location: ${data.location.lat.toFixed(6)}, ${data.location.lng.toFixed(6)}${
          data.location.address ? ` (${data.location.address})` : ""
        }`
      : "Location: unknown";

    const systemPrompt = `You are a professional Street Audit Reporter. Analyze the provided ${data.mediaKind === "video" ? "video frame" : "photograph"} of a street/road scene and identify infrastructure and safety issues.

Focus areas:
- Potholes and road surface damage
- Footpath / sidewalk condition and obstructions
- Encroachments (illegal parking, vendors, structures blocking public way)
- Traffic-related issues (signage, signals, congestion hazards)
- Cycling infrastructure problems (missing/damaged bike lanes)
- Pedestrian safety (crossings, ramps, lighting, accessibility)

Return a strict JSON object with this schema:
{
  "summary": "one paragraph professional audit summary",
  "severity": "low" | "medium" | "high",
  "categories": ["Potholes", "Footpath", ...],
  "issues": [
    { "title": "...", "description": "...", "category": "...", "severity": "low|medium|high" }
  ],
  "recommendations": ["actionable fix 1", "..."]
}

Be specific, factual, and cite what you visibly observe. Do not invent details.`;

    const userText = `${locText}\n\nPlease audit this ${data.mediaKind === "video" ? "video frame" : "image"} and report all visible street/road infrastructure issues.`;

    const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-3-flash-preview",
        messages: [
          { role: "system", content: systemPrompt },
          {
            role: "user",
            content: [
              { type: "text", text: userText },
              { type: "image_url", image_url: { url: data.imageDataUrl } },
            ],
          },
        ],
        response_format: { type: "json_object" },
      }),
    });

    if (!res.ok) {
      const body = await res.text();
      if (res.status === 429) throw new Error("Rate limit exceeded. Try again shortly.");
      if (res.status === 402)
        throw new Error("AI credits exhausted. Please add credits to your workspace.");
      throw new Error(`AI request failed (${res.status}): ${body}`);
    }

    const json = (await res.json()) as {
      choices: { message: { content: string } }[];
    };
    const raw = json.choices?.[0]?.message?.content ?? "{}";
    let parsed: Report;
    try {
      parsed = JSON.parse(raw);
    } catch {
      // Try to strip code fences
      const cleaned = raw.replace(/^```json\s*|\s*```$/g, "").trim();
      parsed = JSON.parse(cleaned);
    }
    return {
      summary: parsed.summary ?? "No summary available.",
      severity: parsed.severity ?? "low",
      categories: parsed.categories ?? [],
      issues: parsed.issues ?? [],
      recommendations: parsed.recommendations ?? [],
    };
  });
