import { useEffect, useId, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Camera,
  CameraOff,
  ExternalLink,
  FileEdit,
  Loader2,
  Minus,
  Package,
  Plus,
  ScanLine,
  Search,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { adminGetProduct, adminUpdateProduct } from "@/lib/admin.functions";
import { listPublishedProducts } from "@/lib/catalog.functions";
import type { CatalogProduct } from "@/lib/catalog";
import { formatPrice } from "@/lib/store-data";

/** Extract SKU from a scanned QR URL (e.g. https://site/p/UVB-2001) or raw barcode string. */
function extractSkuFromScan(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  try {
    if (/^https?:\/\//i.test(trimmed)) {
      const url = new URL(trimmed);
      const parts = url.pathname.split("/").filter(Boolean);
      const pIdx = parts.findIndex((seg) => seg.toLowerCase() === "p" || seg.toLowerCase() === "product");
      const nextSeg = pIdx !== -1 ? parts[pIdx + 1] : undefined;
      if (nextSeg) {
        return decodeURIComponent(nextSeg);
      }
      const lastSeg = parts[parts.length - 1];
      if (lastSeg) return decodeURIComponent(lastSeg);
    }
  } catch {
    // treat as raw SKU
  }
  return trimmed;
}

export function ScanLookupDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const rawId = useId();
  const scannerRegionId = `uv-qr-reader-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const scannerRef = useRef<any>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [codeInput, setCodeInput] = useState("");
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [updatingStock, setUpdatingStock] = useState(false);
  const [product, setProduct] = useState<CatalogProduct | null>(null);
  const [notFoundCode, setNotFoundCode] = useState<string | null>(null);

  async function stopCamera() {
    const inst = scannerRef.current;
    scannerRef.current = null;
    setCameraActive(false);
    if (!inst) return;
    try {
      if (inst.isScanning) {
        await inst.stop();
      }
      await inst.clear();
    } catch {
      // ignore cleanup errors
    }
  }

  // Stop camera when dialog closes
  useEffect(() => {
    if (!open) {
      void stopCamera();
      setCameraError(null);
      setNotFoundCode(null);
      setCodeInput("");
    } else {
      setTimeout(() => inputRef.current?.focus(), 120);
    }
  }, [open]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, []);

  async function lookupCode(raw: string) {
    const sku = extractSkuFromScan(raw);
    if (!sku) return;
    setLoading(true);
    setNotFoundCode(null);
    setProduct(null);
    setCodeInput(sku);

    try {
      const found = await adminGetProduct({ data: { id: sku } });
      setProduct(found);
      return;
    } catch {
      // Fallback to published catalog (handles slug or demo products)
      try {
        const catalog = await listPublishedProducts();
        const lower = sku.toLowerCase();
        const match = catalog.find(
          (p) =>
            p.sku.toLowerCase() === lower ||
            p.id.toLowerCase() === lower ||
            p.slug.toLowerCase() === lower,
        );
        if (match) {
          setProduct(match);
          return;
        }
      } catch {
        // ignore fallback errors
      }
      setNotFoundCode(sku);
    } finally {
      setLoading(false);
    }
  }

  async function startCamera() {
    setCameraError(null);
    setProduct(null);
    setNotFoundCode(null);
    setCameraActive(true);

    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      // Wait a tick for the scanner div to mount
      await new Promise((r) => setTimeout(r, 80));
      const el = document.getElementById(scannerRegionId);
      if (!el) {
        setCameraActive(false);
        return;
      }
      const qr = new Html5Qrcode(scannerRegionId);
      scannerRef.current = qr;
      await qr.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 230, height: 180 } },
        (decodedText: string) => {
          void stopCamera();
          void lookupCode(decodedText);
        },
        () => {
          // ignore per-frame decode misses
        },
      );
    } catch (err: any) {
      setCameraActive(false);
      setCameraError(
        err?.message ||
          "Could not access camera. Check browser permissions or use a USB/Bluetooth scanner below.",
      );
    }
  }

  async function adjustStock(delta: number) {
    if (!product) return;
    const nextStock = Math.max(0, product.stock + delta);
    setUpdatingStock(true);
    try {
      await adminUpdateProduct({
        data: { id: product.dbId || product.id, stock: nextStock },
      });
      setProduct({ ...product, stock: nextStock });
      toast.success(`Stock updated to ${nextStock}`);
    } catch (err: any) {
      toast.error(err?.message || "Failed to update stock");
    } finally {
      setUpdatingStock(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ScanLine className="h-5 w-5 text-primary" />
            Scan Product QR / Barcode
          </DialogTitle>
          <DialogDescription>
            Scan with your camera or a USB/Bluetooth barcode scanner to reveal live price, stock,
            and quick actions.
          </DialogDescription>
        </DialogHeader>

        {/* Manual / USB-Bluetooth Scanner Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void lookupCode(codeInput);
          }}
          className="flex gap-2"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={inputRef}
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value)}
              placeholder="Scan barcode or type SKU (e.g. UVB-2001)…"
              className="pl-9 font-mono text-sm"
            />
          </div>
          <Button type="submit" disabled={loading || !codeInput.trim()}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Lookup"}
          </Button>
        </form>

        {/* Camera Controls & Viewport */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">Camera scanner</span>
            {cameraActive ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                onClick={() => void stopCamera()}
              >
                <CameraOff className="h-3.5 w-3.5" /> Stop camera
              </Button>
            ) : (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                onClick={() => void startCamera()}
              >
                <Camera className="h-3.5 w-3.5" /> Start camera scan
              </Button>
            )}
          </div>

          {cameraActive && (
            <div className="overflow-hidden rounded-xl border border-border bg-black">
              <div id={scannerRegionId} className="w-full" />
            </div>
          )}

          {cameraError && (
            <p className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {cameraError}
            </p>
          )}
        </div>

        {/* Not Found State */}
        {notFoundCode && (
          <div className="rounded-2xl border border-border bg-surface-muted/50 p-4 text-center">
            <p className="text-sm font-semibold">No product found for &ldquo;{notFoundCode}&rdquo;</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Verify the SKU or check if the product has been added to your catalogue.
            </p>
          </div>
        )}

        {/* Scanned Product Quick-Info Card */}
        {product && (
          <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
            <div className="flex gap-3.5 p-4">
              {product.images?.[0] ? (
                <img
                  src={product.images[0]}
                  alt={product.name}
                  className="h-20 w-20 shrink-0 rounded-xl border border-border object-cover"
                />
              ) : (
                <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-muted">
                  <Package className="h-6 w-6 text-muted-foreground" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="secondary" className="font-mono text-[10px]">
                    {product.sku}
                  </Badge>
                  <Badge
                    variant={product.status === "Published" ? "default" : "outline"}
                    className="text-[10px]"
                  >
                    {product.status}
                  </Badge>
                </div>
                <p className="mt-1 line-clamp-2 text-sm font-bold leading-snug">{product.name}</p>
                <p className="text-xs text-muted-foreground">
                  {product.brand} · {product.category}
                </p>
              </div>
            </div>

            {/* Price & Quick Stock Adjust */}
            <div className="grid grid-cols-2 gap-3 border-t border-border bg-surface-muted/50 p-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Price
                </p>
                <p className="mt-0.5 font-display text-xl font-extrabold">
                  {formatPrice(product.price)}
                </p>
                {product.compareAt && product.compareAt > product.price && (
                  <p className="text-xs text-muted-foreground line-through">
                    {formatPrice(product.compareAt)}
                  </p>
                )}
              </div>

              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Stock
                </p>
                <div className="mt-1 flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    disabled={updatingStock || product.stock <= 0}
                    onClick={() => void adjustStock(-1)}
                    aria-label="Decrease stock"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </Button>
                  <span className="min-w-8 text-center font-display text-lg font-extrabold">
                    {product.stock}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    disabled={updatingStock}
                    onClick={() => void adjustStock(1)}
                    aria-label="Increase stock"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </div>

            {/* Quick Specs Preview */}
            {Object.keys(product.specs ?? {}).length > 0 && (
              <div className="flex flex-wrap gap-1.5 border-t border-border px-4 py-2.5">
                {Object.entries(product.specs)
                  .slice(0, 4)
                  .map(([k, v]) => (
                    <span
                      key={k}
                      className="rounded-md bg-surface-muted px-2 py-0.5 text-[11px] text-muted-foreground"
                    >
                      <strong className="text-foreground">{k}:</strong> {v}
                    </span>
                  ))}
              </div>
            )}

            {/* Quick Links */}
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border p-3">
              <Button asChild variant="outline" size="sm" className="h-8 text-xs">
                <a
                  href={`/p/${encodeURIComponent(product.sku)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> Customer View
                </a>
              </Button>
              <Button
                asChild
                variant="hero"
                size="sm"
                className="h-8 text-xs"
                onClick={() => onOpenChange(false)}
              >
                <Link to="/dashboard/product/$id/edit" params={{ id: product.dbId || product.id }}>
                  <FileEdit className="h-3.5 w-3.5" /> Edit Product
                </Link>
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
