import { createServerFn } from "@tanstack/react-start";
import { getAdminClient } from "@/lib/admin.functions";
import { listPublishedProducts } from "@/lib/catalog.functions";
import type { CatalogProduct } from "@/lib/catalog";
import { STORE } from "@/lib/store-data";

export interface VisualMatchResult {
  product: CatalogProduct;
  score: number; // 0 - 100
  matchReason: string;
}

export interface VisualAnalysis {
  detectedCategory: string;
  department: string;
  itemType: string;
  colors: string[];
  styleTags: string[];
}

export interface SourcingRequestData {
  customerName: string;
  whatsappNumber: string;
  preferredSize?: string | undefined;
  budget?: string | undefined;
  notes?: string | undefined;
  imageUrl?: string | undefined;
  imageBase64?: string | undefined;
}

function parseVisionJson(rawText: string): VisualAnalysis | null {
  if (!rawText) return null;
  const cleaned = rawText.replace(/```json/gi, "").replace(/```/g, "").trim();
  const match = cleaned.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]);
    if (!parsed || typeof parsed !== "object") return null;
    return {
      detectedCategory: String(parsed.detectedCategory || "All Collections").trim(),
      department: String(parsed.department || "Unisex").trim(),
      itemType: String(parsed.itemType || "Boutique Item").trim(),
      colors: Array.isArray(parsed.colors)
        ? parsed.colors.map((c: unknown) => String(c).trim()).filter(Boolean)
        : [],
      styleTags: Array.isArray(parsed.styleTags)
        ? parsed.styleTags.map((t: unknown) => String(t).trim()).filter(Boolean)
        : [],
    };
  } catch {
    return null;
  }
}

const KEYWORD_CATEGORY_RULES: Array<{ pattern: RegExp; categoryHints: string[]; label: string }> = [
  {
    pattern: /\b(sneaker|sneakers|trainer|jordan|dunk|nike|adidas|yeezy|air\s*force|runner|kicks)\b/i,
    categoryHints: ["Sneakers"],
    label: "Sneakers",
  },
  {
    pattern: /\b(heel|heels|stiletto|pump|pumps|wedge)\b/i,
    categoryHints: ["Ladies Heels"],
    label: "Ladies Heels",
  },
  {
    pattern: /\b(slipper|slippers|slide|slides|sandal|sandals|flip\s*flop|birkenstock|crocs)\b/i,
    categoryHints: ["Slippers"],
    label: "Slippers",
  },
  {
    pattern: /\b(loafer|oxford|derby|brogue|monk|dress\s*shoe|executive\s*shoe|formal\s*shoe)\b/i,
    categoryHints: ["Executive Shoes"],
    label: "Executive Shoes",
  },
  {
    pattern: /\b(bag|bags|backpack|tote|purse|clutch|handbag|crossbody|duffel|satchel|sling)\b/i,
    categoryHints: ["Bags & Backpacks"],
    label: "Bag",
  },
  {
    pattern: /\b(bangle|bangles|cuff)\b/i,
    categoryHints: ["Ladies Bangles", "Jewelry & Timepieces"],
    label: "Bangle",
  },
  {
    pattern: /\b(watch|timepiece|rolex|patek|ap|chain|necklace|ring|bracelet|iced|cuban|jewelry|jewellery|earring)\b/i,
    categoryHints: ["Jewelry & Timepieces"],
    label: "Jewelry / Watch",
  },
  {
    pattern: /\b(cap|caps|hat|hats|beanie|bucket|belt|sunglass|sunglasses|glasses|scarf|accessor)\b/i,
    categoryHints: ["Hats, Caps & Accessories"],
    label: "Accessory / Headwear",
  },
  {
    pattern: /\b(suit|suits|blazer|tuxedo|tailor|waistcoat)\b/i,
    categoryHints: ["Suits & Tailoring"],
    label: "Suit / Blazer",
  },
  {
    pattern: /\b(two\s*piece|2\s*piece|tracksuit|co-?ord|matching\s*set|set)\b/i,
    categoryHints: ["Two Pieces & Sets"],
    label: "Two-Piece Set",
  },
  {
    pattern: /\b(jean|jeans|denim|cargo|pant|pants|trouser|trousers|short|shorts|skirt|skirts|chino|jogger)\b/i,
    categoryHints: ["Bottoms, Jeans & Skirts"],
    label: "Bottoms",
  },
  {
    pattern: /\b(shirt|tee|t-?shirt|polo|top|tops|blouse|jersey|tank|flannel|cuban)\b/i,
    categoryHints: ["Tops & Shirts"],
    label: "Top / Shirt",
  },
  {
    pattern: /\b(hoodie|sweatshirt|streetwear|oversized|jacket|bomber|varsity|pullover)\b/i,
    categoryHints: ["Unisex Streetwear", "Clothing & Apparel"],
    label: "Streetwear",
  },
];

function matchLiveCategory(candidate: string, liveCategories: string[]): string | null {
  const clean = candidate.trim().toLowerCase();
  if (!clean) return null;

  const exact = liveCategories.find((c) => c.toLowerCase() === clean);
  if (exact) return exact;

  const partial = liveCategories.find(
    (c) => c.toLowerCase().includes(clean) || clean.includes(c.toLowerCase()),
  );
  if (partial) return partial;

  // Token overlap fallback (e.g. "Footwear & Sneakers" -> "Sneakers")
  const tokens = clean.split(/[^a-z0-9]+/).filter((t) => t.length >= 3);
  for (const cat of liveCategories) {
    const catLower = cat.toLowerCase();
    if (tokens.some((tok) => catLower.includes(tok))) {
      return cat;
    }
  }
  return null;
}

function extractFilenameKeywords(fileName?: string): string[] {
  if (!fileName) return [];
  const withoutExt = fileName.replace(/\.[a-z0-9]{2,5}$/i, "");
  const cleaned = withoutExt
    .replace(/^(img|pxl|dsc|photo|image|screenshot|whatsapp\s*image|snapchat|fb_img)[-_ ]*/i, "")
    .replace(/\b\d{4,}[-_]\d+[-_]\d+\b/g, " ")
    .replace(/[^a-zA-Z]+/g, " ")
    .trim();
  const stop = new Set(["img", "image", "photo", "pic", "picture", "whatsapp", "screenshot", "edited", "copy", "download", "file"]);
  return cleaned
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !stop.has(w))
    .slice(0, 6);
}

// ─── Automated Visual Search Server Function ──────────────────────────────────

export const searchSimilarProducts = createServerFn({ method: "POST" })
  .validator(
    (data: {
      imageBase64?: string | undefined;
      imageUrl?: string | undefined;
      hintCategory?: string | undefined;
      fileName?: string | undefined;
      clientDetectedColors?: string[] | undefined;
    }) => data,
  )
  .handler(
    async ({
      data,
    }): Promise<{
      matches: VisualMatchResult[];
      analysis: VisualAnalysis;
      availableCategories: string[];
      mode: "ai" | "visual-fallback";
    }> => {
      // 1. Fetch available published products
      const catalog = await listPublishedProducts();
      const liveCategories = Array.from(
        new Set(catalog.map((p) => p.category).filter(Boolean)),
      );

      // 2. Multimodal AI Analysis with Gemini, GitHub Models (GPT-4o-mini), Grok (xAI), Hugging Face, or OpenRouter
      const geminiKey =
        process.env["GEMINI_API_KEY"] ||
        process.env["VITE_GEMINI_API_KEY"] ||
        process.env["GOOGLE_AI_KEY"];
      const githubToken = process.env["GITHUB_TOKEN"] || process.env["GH_TOKEN"];
      const xaiKey = process.env["XAI_API_KEY"] || process.env["GROK_API_KEY"];
      const hfToken = process.env["HF_TOKEN"] || process.env["HUGGINGFACE_TOKEN"];
      const openRouterKey = process.env["OPENROUTER_API_KEY"];

      let analysis: VisualAnalysis | null = null;
      let mode: "ai" | "visual-fallback" = "visual-fallback";

      const categoryOptions =
        liveCategories.length > 0
          ? liveCategories.map((c) => `"${c}"`).join(" | ")
          : `"Tops & Shirts" | "Sneakers" | "Bags & Backpacks" | "Bottoms, Jeans & Skirts" | "Jewelry & Timepieces"`;

      const fashionPrompt = `You are a fashion retail visual search AI for "Urban Vault", a unisex boutique in Ghana.
Analyze this fashion product photo and respond ONLY with a raw JSON object (no markdown, no backticks, no explanations) matching this exact format:
{
  "detectedCategory": ${categoryOptions},
  "department": "Men" | "Women" | "Unisex",
  "itemType": "short specific item type e.g. Graphic Tee, Low-Top Sneaker, Leather Tote, Iced Watch, Cargo Pants",
  "colors": ["Primary Color", "Secondary Color"],
  "styleTags": ["tag1", "tag2", "tag3", "tag4"]
}`;

      const mimeMatch = data.imageBase64?.match(/data:([a-zA-Z0-9]+\/[a-zA-Z0-9-.+]+);base64,/);
      const mimeType = mimeMatch && mimeMatch[1] ? mimeMatch[1] : "image/jpeg";
      const isRasterImage = Boolean(data.imageBase64) && mimeType !== "image/svg+xml";

      if (data.imageBase64 && isRasterImage && !data.hintCategory) {
        const cleanBase64 = data.imageBase64.includes(",")
          ? (data.imageBase64.split(",")[1] ?? data.imageBase64)
          : data.imageBase64;
        const fullDataUri = `data:${mimeType};base64,${cleanBase64}`;

        // A. Try Gemini Vision (2.5 Flash -> 2.0 Flash)
        if (geminiKey && !analysis) {
          for (const model of ["gemini-2.5-flash", "gemini-2.0-flash"]) {
            if (analysis) break;
            try {
              const response = await fetch(
                `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`,
                {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    contents: [
                      {
                        parts: [
                          { text: fashionPrompt },
                          {
                            inline_data: {
                              mime_type: mimeType,
                              data: cleanBase64,
                            },
                          },
                        ],
                      },
                    ],
                    generationConfig: {
                      temperature: 0.2,
                      maxOutputTokens: 400,
                    },
                  }),
                },
              );

              if (response.ok) {
                const resJson: any = await response.json();
                const rawText: string =
                  resJson?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
                const parsed = parseVisionJson(rawText);
                if (parsed) {
                  analysis = parsed;
                  mode = "ai";
                }
              }
            } catch (err) {
              console.warn(`[searchSimilarProducts] Gemini (${model}) error:`, err);
            }
          }
        }

        // B. Try GitHub Models (GPT-4o-mini Vision)
        if (githubToken && !analysis) {
          try {
            const response = await fetch("https://models.inference.ai.azure.com/chat/completions", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${githubToken}`,
              },
              body: JSON.stringify({
                model: "gpt-4o-mini",
                messages: [
                  {
                    role: "user",
                    content: [
                      { type: "text", text: fashionPrompt },
                      { type: "image_url", image_url: { url: fullDataUri } },
                    ],
                  },
                ],
                temperature: 0.2,
                max_tokens: 400,
              }),
            });

            if (response.ok) {
              const resJson: any = await response.json();
              const rawText: string = resJson?.choices?.[0]?.message?.content?.trim() || "";
              const parsed = parseVisionJson(rawText);
              if (parsed) {
                analysis = parsed;
                mode = "ai";
              }
            }
          } catch (err) {
            console.warn("[searchSimilarProducts] GitHub Models error:", err);
          }
        }

        // C. Try Grok (xAI API)
        if (xaiKey && !analysis) {
          try {
            const response = await fetch("https://api.x.ai/v1/chat/completions", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${xaiKey}`,
              },
              body: JSON.stringify({
                model: "grok-2-vision-1212",
                messages: [
                  {
                    role: "user",
                    content: [
                      { type: "text", text: fashionPrompt },
                      { type: "image_url", image_url: { url: fullDataUri } },
                    ],
                  },
                ],
                temperature: 0.2,
                max_tokens: 400,
              }),
            });

            if (response.ok) {
              const resJson: any = await response.json();
              const rawText: string = resJson?.choices?.[0]?.message?.content?.trim() || "";
              const parsed = parseVisionJson(rawText);
              if (parsed) {
                analysis = parsed;
                mode = "ai";
              }
            }
          } catch (err) {
            console.warn("[searchSimilarProducts] Grok (xAI) error:", err);
          }
        }

        // D. Try Hugging Face Serverless Vision API
        if (hfToken && !analysis) {
          try {
            const response = await fetch(
              "https://router.huggingface.co/hf-inference/models/Qwen/Qwen2.5-VL-7B-Instruct/v1/chat/completions",
              {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${hfToken}`,
                },
                body: JSON.stringify({
                  messages: [
                    {
                      role: "user",
                      content: [
                        { type: "text", text: fashionPrompt },
                        { type: "image_url", image_url: { url: fullDataUri } },
                      ],
                    },
                  ],
                  temperature: 0.2,
                  max_tokens: 400,
                }),
              },
            );

            if (response.ok) {
              const resJson: any = await response.json();
              const rawText: string = resJson?.choices?.[0]?.message?.content?.trim() || "";
              const parsed = parseVisionJson(rawText);
              if (parsed) {
                analysis = parsed;
                mode = "ai";
              }
            }
          } catch (err) {
            console.warn("[searchSimilarProducts] Hugging Face error:", err);
          }
        }

        // E. Try OpenRouter Free Vision
        if (openRouterKey && !analysis) {
          try {
            const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${openRouterKey}`,
              },
              body: JSON.stringify({
                model: "openrouter/free",
                messages: [
                  {
                    role: "user",
                    content: [
                      { type: "text", text: fashionPrompt },
                      { type: "image_url", image_url: { url: fullDataUri } },
                    ],
                  },
                ],
                temperature: 0.2,
                max_tokens: 400,
              }),
            });

            if (response.ok) {
              const resJson: any = await response.json();
              const rawText: string = resJson?.choices?.[0]?.message?.content?.trim() || "";
              const parsed = parseVisionJson(rawText);
              if (parsed) {
                analysis = parsed;
                mode = "ai";
              }
            }
          } catch (err) {
            console.warn("[searchSimilarProducts] OpenRouter error:", err);
          }
        }
      }

      // 3. Smart Fallback Heuristic Analysis (uses live categories, hint, filename keywords & detected colors)
      if (!analysis) {
        const hint = (data.hintCategory || "").trim();
        const fileKeywords = extractFilenameKeywords(data.fileName);
        const fileText = fileKeywords.join(" ");

        let detectedCategory: string | null = hint ? matchLiveCategory(hint, liveCategories) : null;
        let inferredLabel = hint || "";

        if (!detectedCategory && fileText) {
          for (const rule of KEYWORD_CATEGORY_RULES) {
            if (rule.pattern.test(fileText)) {
              for (const catHint of rule.categoryHints) {
                const matched = matchLiveCategory(catHint, liveCategories);
                if (matched) {
                  detectedCategory = matched;
                  inferredLabel = rule.label;
                  break;
                }
              }
              if (detectedCategory) break;
            }
          }
        }

        const detectedColors =
          data.clientDetectedColors && data.clientDetectedColors.length > 0
            ? data.clientDetectedColors
            : ["Black", "Neutral"];

        analysis = {
          detectedCategory: detectedCategory || "All Collections",
          department: "Unisex",
          itemType: inferredLabel || (detectedCategory ? `${detectedCategory} Piece` : "Boutique Piece"),
          colors: detectedColors,
          styleTags: fileKeywords.length > 0 ? fileKeywords : ["boutique", "unisex"],
        };
      } else {
        // Normalize AI-detected category to an exact live category when possible
        const normalized = matchLiveCategory(analysis.detectedCategory, liveCategories);
        if (normalized) {
          analysis.detectedCategory = normalized;
        }
      }

      // 4. Rank catalogue items based on attributes
      const targetCat = analysis.detectedCategory.toLowerCase();
      const isAllCategories = targetCat === "all collections" || targetCat === "all";
      const targetTags = analysis.styleTags.map((t) => t.toLowerCase()).filter(Boolean);
      const targetColors = analysis.colors.map((c) => c.toLowerCase()).filter(Boolean);
      const targetItem = analysis.itemType.toLowerCase();
      const targetItemWords = targetItem
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3 && w !== "piece" && w !== "item" && w !== "boutique");

      const scored = catalog.map((product) => {
        let score = 48;
        const reasons: string[] = [];
        const pCat = (product.category || "").toLowerCase();
        const pText = `${product.name} ${product.brand} ${product.blurb || ""} ${product.category}`.toLowerCase();

        // Category match (+35 pts)
        if (!isAllCategories) {
          if (pCat === targetCat) {
            score += 35;
            reasons.push(product.category);
          } else if (pCat.includes(targetCat) || targetCat.includes(pCat)) {
            score += 22;
            reasons.push(product.category);
          }
        }

        // Item type & keyword match (+18 pts)
        if (targetItem && targetItem.length >= 3 && pText.includes(targetItem)) {
          score += 18;
          reasons.push(analysis.itemType);
        } else if (targetItemWords.length > 0) {
          const itemWordHits = targetItemWords.filter((w) => pText.includes(w)).length;
          if (itemWordHits > 0) {
            score += Math.min(16, itemWordHits * 8);
            reasons.push("Style match");
          }
        }

        // Style tags (+12 pts)
        let matchedTagCount = 0;
        for (const tag of targetTags) {
          if (tag.length >= 3 && pText.includes(tag)) matchedTagCount++;
        }
        if (matchedTagCount > 0) {
          score += Math.min(12, matchedTagCount * 4);
          if (!reasons.includes("Style match")) reasons.push("Style match");
        }

        // Color match in specs or text (+14 pts)
        const specs = (product.specs as Record<string, any>) || {};
        const colorSpec = (specs["Color"] || specs["color"] || "").toString().toLowerCase();
        for (const col of targetColors) {
          if (col === "neutral" || col === "earth tone") continue;
          if (colorSpec.includes(col) || pText.includes(col)) {
            score += 14;
            reasons.push(`${col.charAt(0).toUpperCase() + col.slice(1)} tone`);
            break;
          }
        }

        // Prefer in-stock items slightly
        if (product.stock > 0) {
          score += 4;
        }

        const finalScore = Math.min(98, Math.max(62, score));
        const reasonText =
          reasons.length > 0
            ? reasons.slice(0, 2).join(" • ")
            : product.category || "Boutique Match";

        return {
          product,
          score: finalScore,
          matchReason: reasonText,
        };
      });

      scored.sort((a, b) => b.score - a.score);

      return {
        matches: scored.slice(0, 8),
        analysis,
        availableCategories: liveCategories,
        mode,
      };
    },
  );

// ─── Customer Sourcing Concierge Server Function ──────────────────────────────

export const submitSourcingRequest = createServerFn({ method: "POST" })
  .validator((data: SourcingRequestData) => data)
  .handler(async ({ data }) => {
    let publicImageUrl = data.imageUrl || "";

    // 1. If base64 was provided, upload to Supabase storage under `sourcing/`
    if (data.imageBase64 && !publicImageUrl) {
      try {
        const supabase = getAdminClient();
        const cleanBase64 = data.imageBase64.includes(",")
          ? (data.imageBase64.split(",")[1] ?? "")
          : data.imageBase64;
        const buffer = Buffer.from(cleanBase64, "base64");
        const fileName = `sourcing_${Date.now()}_${Math.floor(1000 + Math.random() * 9000)}.jpg`;
        const path = `sourcing/${fileName}`;

        const { error: uploadError } = await supabase.storage
          .from("product-images")
          .upload(path, buffer, { contentType: "image/jpeg", upsert: true });

        if (!uploadError) {
          const { data: urlData } = supabase.storage
            .from("product-images")
            .getPublicUrl(path);
          publicImageUrl = urlData.publicUrl;
        }
      } catch (err) {
        console.warn("[submitSourcingRequest] Image upload warning:", err);
      }
    }

    // 2. Try saving to Supabase `sourcing_requests` table if it exists
    let requestId = `SR-${Date.now().toString().slice(-6)}`;
    try {
      const supabase = getAdminClient() as any;
      const { data: inserted, error: dbError } = await supabase
        .from("sourcing_requests")
        .insert({
          customer_name: data.customerName,
          whatsapp_number: data.whatsappNumber,
          preferred_size: data.preferredSize || null,
          budget: data.budget || null,
          notes: data.notes || null,
          image_url: publicImageUrl || null,
          status: "pending",
        })
        .select("id")
        .single();

      if (!dbError && inserted?.id) {
        requestId = inserted.id;
      }
    } catch {
      // Table may not exist yet, continue gracefully
    }

    // 3. Build WhatsApp Direct Concierge link
    const lines = [
      `*🌟 NEW SOURCING REQUEST — ${STORE.name}*`,
      `*Request ID:* #${requestId}`,
      `*Customer:* ${data.customerName}`,
      `*WhatsApp:* ${data.whatsappNumber}`,
      data.preferredSize ? `*Size:* ${data.preferredSize}` : "",
      data.budget ? `*Budget:* GH₵ ${data.budget}` : "",
      data.notes ? `*Notes:* ${data.notes}` : "",
      publicImageUrl ? `*Photo:* ${publicImageUrl}` : "",
      `\n_Hi ${STORE.name}, I'm looking for this item. Can you help me find or source it?_`,
    ].filter(Boolean);

    const waText = encodeURIComponent(lines.join("\n"));
    const whatsappUrl = `https://wa.me/${STORE.whatsappRaw}?text=${waText}`;

    return {
      ok: true,
      requestId,
      imageUrl: publicImageUrl,
      whatsappUrl,
    };
  });

// ─── Admin List Sourcing Requests ─────────────────────────────────────────────

export const adminListSourcingRequests = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const supabase = getAdminClient() as any;
    const { data, error } = await supabase
      .from("sourcing_requests")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) return [];
    return data ?? [];
  } catch {
    return [];
  }
});
