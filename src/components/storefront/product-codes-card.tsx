import { useEffect, useState } from "react";
import QRCode from "qrcode";
import JsBarcode from "jsbarcode";
import { Check, Copy, QrCode } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { formatPrice, STORE } from "@/lib/store-data";

export function ProductCodesCard({
  sku,
  name,
  price,
}: {
  sku: string;
  name: string;
  price: number;
}) {
  const [qrUrl, setQrUrl] = useState<string>("");
  const [barcodeUrl, setBarcodeUrl] = useState<string>("");
  const [scanUrl, setScanUrl] = useState<string>("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const code = sku.trim();
    if (!code || typeof window === "undefined") return;

    const fullUrl = `${window.location.origin}/p/${encodeURIComponent(code)}`;
    setScanUrl(fullUrl);

    let cancelled = false;
    void QRCode.toDataURL(fullUrl, {
      width: 220,
      margin: 1,
      color: { dark: "#09090b", light: "#ffffff" },
    })
      .then((dataUrl) => {
        if (!cancelled) setQrUrl(dataUrl);
      })
      .catch(() => {});

    try {
      const canvas = document.createElement("canvas");
      JsBarcode(canvas, code, {
        format: "CODE128",
        width: 1.6,
        height: 40,
        displayValue: true,
        fontSize: 12,
        fontOptions: "bold",
        margin: 4,
        background: "#ffffff",
        lineColor: "#09090b",
      });
      setBarcodeUrl(canvas.toDataURL("image/png"));
    } catch {
      setBarcodeUrl("");
    }

    return () => {
      cancelled = true;
    };
  }, [sku]);

  if (!sku) return null;

  return (
    <div className="mt-5 rounded-2xl border border-border bg-card p-4 shadow-xs">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <QrCode className="h-4 w-4 text-primary" />
          <span className="text-xs font-bold uppercase tracking-wider text-foreground">
            Product QR &amp; Barcode
          </span>
        </div>
        {scanUrl && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
            onClick={() => {
              void navigator.clipboard.writeText(scanUrl);
              setCopied(true);
              toast.success("Quick-scan link copied");
              setTimeout(() => setCopied(false), 1800);
            }}
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copied" : "Copy link"}
          </Button>
        )}
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-4 rounded-xl bg-white p-3.5 text-zinc-950">
        {/* QR Code */}
        <div className="flex shrink-0 flex-col items-center">
          {qrUrl ? (
            <img
              src={qrUrl}
              alt={`QR code for ${name}`}
              className="h-24 w-24 object-contain"
            />
          ) : (
            <div className="h-24 w-24 animate-pulse rounded-lg bg-zinc-100" />
          )}
          <span className="mt-1 text-[10px] font-semibold text-zinc-500">
            Scan for quick info
          </span>
        </div>

        {/* Product Info + Barcode */}
        <div className="flex min-w-0 flex-1 flex-col items-center sm:items-start text-center sm:text-left">
          <p className="text-[10px] font-extrabold uppercase tracking-widest text-zinc-500">
            {STORE.secondaryName || STORE.name}
          </p>
          <p className="line-clamp-1 text-xs font-bold text-zinc-900">{name}</p>
          <p className="font-display text-sm font-black text-zinc-950">{formatPrice(price)}</p>
          {barcodeUrl ? (
            <img
              src={barcodeUrl}
              alt={`Barcode ${sku}`}
              className="mt-1.5 h-11 max-w-full object-contain"
            />
          ) : (
            <p className="mt-1.5 font-mono text-xs font-bold text-zinc-700">{sku}</p>
          )}
        </div>
      </div>
    </div>
  );
}
