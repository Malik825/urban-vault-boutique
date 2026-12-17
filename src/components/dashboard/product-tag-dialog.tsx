import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import JsBarcode from "jsbarcode";
import { Check, Copy, Download, ExternalLink, Printer, QrCode, Tag } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { STORE, formatPrice } from "@/lib/store-data";

export type TaggableProduct = {
  id: string;
  dbId?: string | undefined;
  sku?: string | undefined;
  slug?: string | undefined;
  name: string;
  brand?: string | undefined;
  category?: string | undefined;
  price: number;
  compareAt?: number | null | undefined;
};

type TagStyle = "hang-tag" | "sticker";

type GeneratedTag = {
  product: TaggableProduct;
  code: string;
  scanUrl: string;
  qrDataUrl: string;
  barcodeDataUrl: string;
};

function generateBarcodeDataUrl(code: string): string {
  if (typeof document === "undefined") return "";
  try {
    const canvas = document.createElement("canvas");
    JsBarcode(canvas, code, {
      format: "CODE128",
      width: 1.6,
      height: 36,
      displayValue: true,
      fontSize: 11,
      fontOptions: "bold",
      margin: 4,
      background: "#ffffff",
      lineColor: "#09090b",
    });
    return canvas.toDataURL("image/png");
  } catch {
    return "";
  }
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function ProductTagDialog({
  open,
  onOpenChange,
  products,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  products: TaggableProduct[];
}) {
  const [tagStyle, setTagStyle] = useState<TagStyle>("hang-tag");
  const [copies, setCopies] = useState("1");
  const [showPrice, setShowPrice] = useState(false);
  const [tags, setTags] = useState<GeneratedTag[]>([]);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const origin = useMemo(() => {
    if (typeof window !== "undefined" && window.location.origin) {
      return window.location.origin;
    }
    return "https://urbanvaultgh.store";
  }, []);

  useEffect(() => {
    if (!open || products.length === 0) {
      setTags([]);
      return;
    }

    let cancelled = false;
    async function buildTags() {
      const results: GeneratedTag[] = [];
      for (const product of products) {
        const code = (product.sku || product.id).trim();
        const scanUrl = `${origin}/p/${encodeURIComponent(code)}`;
        let qrDataUrl = "";
        try {
          qrDataUrl = await QRCode.toDataURL(scanUrl, {
            width: 240,
            margin: 1,
            color: { dark: "#09090b", light: "#ffffff" },
          });
        } catch {
          qrDataUrl = "";
        }
        const barcodeDataUrl = generateBarcodeDataUrl(code);
        results.push({ product, code, scanUrl, qrDataUrl, barcodeDataUrl });
      }
      if (!cancelled) setTags(results);
    }

    void buildTags();
    return () => {
      cancelled = true;
    };
  }, [open, products, origin]);

  function handleCopyUrl(tag: GeneratedTag) {
    void navigator.clipboard.writeText(tag.scanUrl);
    setCopiedCode(tag.code);
    toast.success("Scan link copied");
    setTimeout(() => setCopiedCode(null), 1800);
  }

  function handleDownloadQr(tag: GeneratedTag) {
    if (!tag.qrDataUrl) return;
    const a = document.createElement("a");
    a.href = tag.qrDataUrl;
    a.download = `${tag.code}-qr.png`;
    a.click();
    toast.success(`Downloaded ${tag.code}-qr.png`);
  }

  function handlePrint() {
    if (tags.length === 0) return;
    const count = Math.max(1, Number(copies) || 1);
    const expanded: GeneratedTag[] = [];
    for (const t of tags) {
      for (let i = 0; i < count; i++) expanded.push(t);
    }

    const isHangTag = tagStyle === "hang-tag";
    const cardsHtml = expanded
      .map((t) => {
        const priceStr = escapeHtml(formatPrice(t.product.price));
        const compareStr =
          t.product.compareAt && t.product.compareAt > t.product.price
            ? `<span class="compare">${escapeHtml(formatPrice(t.product.compareAt))}</span>`
            : "";
        const priceHtml = showPrice
          ? `<div class="price-row"><span class="price">${priceStr}</span>${compareStr}</div>`
          : "";
        if (isHangTag) {
          return `
            <div class="tag hang-tag">
              <div class="punch-hole"></div>
              <div class="store-name">${escapeHtml(STORE.secondaryName || STORE.name)}</div>
              <div class="product-name">${escapeHtml(t.product.name)}</div>
              ${priceHtml}
              <div class="qr-wrap">
                <img src="${t.qrDataUrl}" alt="QR ${escapeHtml(t.code)}" class="qr" />
                <div class="scan-hint">Scan for price, sizes &amp; details</div>
              </div>
              ${t.barcodeDataUrl ? `<img src="${t.barcodeDataUrl}" alt="Barcode ${escapeHtml(t.code)}" class="barcode" />` : `<div class="sku">${escapeHtml(t.code)}</div>`}
            </div>
          `;
        }
        return `
          <div class="tag sticker">
            <div class="sticker-left">
              <div class="store-name">${escapeHtml(STORE.secondaryName || STORE.name)}</div>
              <div class="product-name">${escapeHtml(t.product.name)}</div>
              ${priceHtml}
              ${t.barcodeDataUrl ? `<img src="${t.barcodeDataUrl}" alt="Barcode ${escapeHtml(t.code)}" class="barcode" />` : `<div class="sku">${escapeHtml(t.code)}</div>`}
            </div>
            <div class="sticker-right">
              <img src="${t.qrDataUrl}" alt="QR ${escapeHtml(t.code)}" class="qr" />
              <div class="scan-hint">Scan info</div>
            </div>
          </div>
        `;
      })
      .join("");

    const printWin = window.open("", "_blank", "width=900,height=700");
    if (!printWin) {
      toast.error("Please allow pop-ups to print product tags");
      return;
    }

    printWin.document.write(`<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Product Tags — ${escapeHtml(STORE.name)}</title>
    <style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body {
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        background: #ffffff;
        color: #09090b;
        padding: 12mm;
      }
      .grid {
        display: flex;
        flex-wrap: wrap;
        gap: 6mm;
        align-items: flex-start;
      }
      .tag {
        border: 1px dashed #a1a1aa;
        border-radius: 6px;
        background: #ffffff;
        break-inside: avoid;
        page-break-inside: avoid;
      }
      .hang-tag {
        width: 55mm;
        padding: 5mm 4mm 4mm;
        display: flex;
        flex-direction: column;
        align-items: center;
        text-align: center;
        gap: 2.5mm;
      }
      .punch-hole {
        width: 4.5mm;
        height: 4.5mm;
        border-radius: 999px;
        border: 1px solid #a1a1aa;
        margin-bottom: 1mm;
      }
      .sticker {
        width: 82mm;
        padding: 3.5mm 4mm;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 3mm;
      }
      .sticker-left {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 1.5mm;
      }
      .sticker-right {
        display: flex;
        flex-direction: column;
        align-items: center;
        flex-shrink: 0;
      }
      .store-name {
        font-size: 8px;
        font-weight: 800;
        letter-spacing: 0.12em;
        text-transform: uppercase;
        color: #52525b;
      }
      .product-name {
        font-size: 11px;
        font-weight: 700;
        line-height: 1.25;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }
      .price-row {
        display: flex;
        align-items: baseline;
        gap: 5px;
        justify-content: center;
      }
      .sticker .price-row { justify-content: flex-start; }
      .price {
        font-size: 15px;
        font-weight: 900;
        letter-spacing: -0.02em;
      }
      .compare {
        font-size: 10px;
        color: #71717a;
        text-decoration: line-through;
      }
      .qr-wrap {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 1mm;
      }
      .hang-tag .qr { width: 26mm; height: 26mm; }
      .sticker .qr { width: 20mm; height: 20mm; }
      .scan-hint {
        font-size: 7.5px;
        font-weight: 600;
        color: #52525b;
      }
      .barcode {
        max-width: 100%;
        height: 11mm;
        object-fit: contain;
      }
      .sku {
        font-family: monospace;
        font-size: 10px;
        font-weight: 700;
      }
      @media print {
        body { padding: 6mm; }
        @page { margin: 6mm; }
      }
    </style>
  </head>
  <body>
    <div class="grid">${cardsHtml}</div>
    <script>
      window.onload = function () {
        setTimeout(function () { window.print(); }, 250);
      };
    </script>
  </body>
</html>`);
    printWin.document.close();
  }

  const single = tags.length === 1 ? tags[0] : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <QrCode className="h-5 w-5 text-primary" />
            {products.length > 1
              ? `Print Product Tags (${products.length} items)`
              : "Product QR & Barcode Tag"}
          </DialogTitle>
          <DialogDescription>
            Attach printed tags to physical products. Customers scan the QR code for instant price
            and details; staff can scan either the QR code or barcode.
          </DialogDescription>
        </DialogHeader>

        {/* Controls */}
        <div className="grid gap-3 rounded-xl border border-border bg-surface-muted/50 p-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-xs">Tag format</Label>
            <Select value={tagStyle} onValueChange={(v) => setTagStyle(v as TagStyle)}>
              <SelectTrigger className="h-9 bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="hang-tag">Hang Tag (Clothing / Footwear)</SelectItem>
                <SelectItem value="sticker">Sticker Label (Boxes / Shelves)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Copies per product</Label>
            <Select value={copies} onValueChange={setCopies}>
              <SelectTrigger className="h-9 bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="1">1 copy each</SelectItem>
                <SelectItem value="2">2 copies each</SelectItem>
                <SelectItem value="3">3 copies each</SelectItem>
                <SelectItem value="5">5 copies each</SelectItem>
                <SelectItem value="10">10 copies each</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-border/60 pt-2.5 sm:col-span-2">
            <div>
              <Label htmlFor="tag-show-price" className="text-xs font-semibold cursor-pointer">
                Show price on tag
              </Label>
              <p className="text-[11px] text-muted-foreground">
                Leave off so you never have to reprint tags when prices change.
              </p>
            </div>
            <Switch id="tag-show-price" checked={showPrice} onCheckedChange={setShowPrice} />
          </div>
        </div>

        {/* Tag Preview Grid */}
        <div className="max-h-[45vh] overflow-y-auto rounded-xl border border-dashed border-border bg-surface-muted/30 p-4">
          <div className="flex flex-wrap justify-center gap-4">
            {tags.map((tag) =>
              tagStyle === "hang-tag" ? (
                <div
                  key={tag.code}
                  className="flex w-52 flex-col items-center rounded-xl border border-border bg-white p-4 text-center text-zinc-950 shadow-xs"
                >
                  <div className="mb-1.5 h-3 w-3 rounded-full border border-zinc-400" />
                  <p className="text-[10px] font-extrabold uppercase tracking-widest text-zinc-500">
                    {STORE.secondaryName || STORE.name}
                  </p>
                  <p className="mt-1 line-clamp-2 text-xs font-bold leading-snug">
                    {tag.product.name}
                  </p>
                  {showPrice && (
                    <div className="mt-1.5 flex items-baseline gap-1.5">
                      <span className="font-display text-base font-black">
                        {formatPrice(tag.product.price)}
                      </span>
                      {tag.product.compareAt && tag.product.compareAt > tag.product.price && (
                        <span className="text-[11px] text-zinc-400 line-through">
                          {formatPrice(tag.product.compareAt)}
                        </span>
                      )}
                    </div>
                  )}
                  {tag.qrDataUrl && (
                    <img
                      src={tag.qrDataUrl}
                      alt={`QR ${tag.code}`}
                      className="mt-2 h-28 w-28 object-contain"
                    />
                  )}
                  <p className="mt-0.5 text-[9px] font-semibold text-zinc-500">
                    Scan for price, sizes &amp; details
                  </p>
                  {tag.barcodeDataUrl && (
                    <img
                      src={tag.barcodeDataUrl}
                      alt={`Barcode ${tag.code}`}
                      className="mt-2 h-10 w-full object-contain"
                    />
                  )}
                </div>
              ) : (
                <div
                  key={tag.code}
                  className="flex w-72 items-center justify-between gap-3 rounded-xl border border-border bg-white p-3 text-zinc-950 shadow-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-[9px] font-extrabold uppercase tracking-widest text-zinc-500">
                      {STORE.secondaryName || STORE.name}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-xs font-bold leading-snug">
                      {tag.product.name}
                    </p>
                    {showPrice && (
                      <div className="mt-1 flex items-baseline gap-1.5">
                        <span className="font-display text-sm font-black">
                          {formatPrice(tag.product.price)}
                        </span>
                        {tag.product.compareAt && tag.product.compareAt > tag.product.price && (
                          <span className="text-[10px] text-zinc-400 line-through">
                            {formatPrice(tag.product.compareAt)}
                          </span>
                        )}
                      </div>
                    )}
                    {tag.barcodeDataUrl && (
                      <img
                        src={tag.barcodeDataUrl}
                        alt={`Barcode ${tag.code}`}
                        className="mt-1.5 h-9 w-full object-contain object-left"
                      />
                    )}
                  </div>
                  <div className="flex shrink-0 flex-col items-center">
                    {tag.qrDataUrl && (
                      <img
                        src={tag.qrDataUrl}
                        alt={`QR ${tag.code}`}
                        className="h-20 w-20 object-contain"
                      />
                    )}
                    <p className="text-[8px] font-semibold text-zinc-500">Scan info</p>
                  </div>
                </div>
              ),
            )}
          </div>
        </div>

        {/* Single-tag quick utilities */}
        {single && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-muted/40 px-3 py-2 text-xs">
            <div className="flex min-w-0 items-center gap-2">
              <Tag className="h-3.5 w-3.5 shrink-0 text-primary" />
              <span className="truncate font-mono text-muted-foreground">{single.scanUrl}</span>
            </div>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 gap-1 px-2 text-xs"
                onClick={() => handleCopyUrl(single)}
              >
                {copiedCode === single.code ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                Copy
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 gap-1 px-2 text-xs"
                onClick={() => handleDownloadQr(single)}
              >
                <Download className="h-3.5 w-3.5" /> PNG
              </Button>
              <Button asChild variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs">
                <a href={single.scanUrl} target="_blank" rel="noreferrer">
                  <ExternalLink className="h-3.5 w-3.5" /> Open
                </a>
              </Button>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button type="button" variant="hero" onClick={handlePrint} disabled={tags.length === 0}>
            <Printer className="h-4 w-4" />
            Print {tags.length * Math.max(1, Number(copies) || 1)} Tag
            {tags.length * Math.max(1, Number(copies) || 1) === 1 ? "" : "s"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
