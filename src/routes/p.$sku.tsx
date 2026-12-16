import { useEffect } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  CheckCircle2,
  MessageCircle,
  Package,
  QrCode,
  ShieldCheck,
  ShoppingCart,
  Tag,
  Truck,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { useCart } from "@/lib/cart";
import { listPublishedProducts, recordProductView } from "@/lib/catalog.functions";
import type { CatalogProduct } from "@/lib/catalog";
import {
  STORE,
  createProductEnquiry,
  formatPrice,
  whatsappLink,
} from "@/lib/store-data";

export const Route = createFileRoute("/p/$sku")({
  loader: async ({ params }) => {
    const target = decodeURIComponent(params.sku).trim().toLowerCase();
    const catalog = await listPublishedProducts();
    const product =
      catalog.find(
        (p) =>
          p.sku.toLowerCase() === target ||
          p.id.toLowerCase() === target ||
          p.slug.toLowerCase() === target,
      ) ?? null;
    return { product, scannedCode: params.sku };
  },
  head: ({ loaderData }) => {
    const p = loaderData?.product;
    if (!p) {
      return {
        meta: [
          { title: `Product Not Found — ${STORE.name}` },
          { name: "robots", content: "noindex" },
        ],
      };
    }
    return {
      meta: [
        { title: `${p.name} — ${formatPrice(p.price)} | ${STORE.name}` },
        {
          name: "description",
          content: `Quick scan info for ${p.name} (${p.sku}) — ${formatPrice(p.price)} at ${STORE.name}.`,
        },
      ],
    };
  },
  component: QuickScanProductPage,
});

function QuickScanProductPage() {
  const { product, scannedCode } = Route.useLoaderData() as {
    product: CatalogProduct | null;
    scannedCode: string;
  };
  const { addItem } = useCart();

  useEffect(() => {
    if (!product) return;
    void recordProductView({ data: { slug: product.slug, id: product.dbId } }).catch(() => {});
  }, [product?.slug, product?.dbId]);

  if (!product) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-12">
        <div className="w-full max-w-md rounded-3xl border border-border bg-card p-8 text-center shadow-card">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-surface-muted text-muted-foreground">
            <QrCode className="h-7 w-7" />
          </div>
          <h1 className="font-display text-xl font-extrabold">Product tag not found</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            We couldn&apos;t find an active listing for code{" "}
            <span className="font-mono font-semibold text-foreground">{scannedCode}</span>. It may
            be sold out or archived.
          </p>
          <div className="mt-6 flex flex-col gap-2.5">
            <Button asChild variant="hero" className="w-full">
              <Link to="/products">
                Browse Collection <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
            <Button asChild variant="outline" className="w-full">
              <a
                href={whatsappLink(
                  `Hello ${STORE.name}, I scanned product tag ${scannedCode} in-store. Is this item still available?`,
                )}
                target="_blank"
                rel="noreferrer"
              >
                <MessageCircle className="h-4 w-4" /> Ask Staff on WhatsApp
              </a>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const savings =
    product.compareAt && product.compareAt > product.price
      ? product.compareAt - product.price
      : 0;
  const discountPct =
    savings > 0 && product.compareAt
      ? Math.round((savings / product.compareAt) * 100)
      : 0;
  const specEntries = Object.entries(product.specs ?? {}).slice(0, 6);
  const inStock = product.stock > 0;
  const lowStock = inStock && product.stock <= (product.lowStockThreshold || 4);

  return (
    <div className="min-h-screen bg-background pb-10">
      {/* Compact Brand Header */}
      <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-lg items-center justify-between px-4">
          <Link to="/" className="flex min-w-0 items-center gap-2.5">
            <img
              src={STORE.logoUrl || "/logo.jpg"}
              alt={STORE.name}
              className="h-8 w-8 shrink-0 rounded-full border border-border/50 object-cover"
            />
            <span className="truncate font-display text-sm font-extrabold">{STORE.name}</span>
          </Link>
          <Badge variant="secondary" className="shrink-0 gap-1 font-mono text-[11px]">
            <QrCode className="h-3 w-3" /> {product.sku}
          </Badge>
        </div>
      </header>

      {/* Mobile-First Quick Info Card */}
      <main className="mx-auto max-w-lg px-4 pt-5">
        <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-card">
          {/* Product Image */}
          <div className="relative aspect-[4/3] w-full overflow-hidden bg-surface-muted">
            <img
              src={product.images?.[0] || "/logo.jpg"}
              alt={product.name}
              className="h-full w-full object-cover"
            />
            <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
              {discountPct > 0 && (
                <Badge className="bg-destructive text-destructive-foreground shadow-sm">
                  Save {discountPct}%
                </Badge>
              )}
              {product.badge && (
                <Badge variant="secondary" className="bg-background/90 backdrop-blur-sm">
                  {product.badge}
                </Badge>
              )}
            </div>
            <div className="absolute bottom-3 right-3">
              <Badge variant="secondary" className="bg-background/90 backdrop-blur-sm text-xs">
                {product.condition}
              </Badge>
            </div>
          </div>

          {/* Core Info & Price */}
          <div className="p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span className="font-semibold uppercase tracking-wider text-primary">
                {product.brand}
              </span>
              <span>{product.category}</span>
            </div>

            <h1 className="mt-1.5 font-display text-xl font-extrabold leading-snug sm:text-2xl">
              {product.name}
            </h1>

            {/* Price & Stock Banner */}
            <div className="mt-4 flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-border bg-surface-muted/70 p-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Price
                </p>
                <div className="mt-0.5 flex items-baseline gap-2.5">
                  <span className="font-display text-3xl font-extrabold tracking-tight text-foreground">
                    {formatPrice(product.price)}
                  </span>
                  {savings > 0 && product.compareAt && (
                    <span className="text-sm text-muted-foreground line-through">
                      {formatPrice(product.compareAt)}
                    </span>
                  )}
                </div>
                {savings > 0 && (
                  <p className="mt-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    You save {formatPrice(savings)}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                {!inStock ? (
                  <Badge variant="secondary" className="gap-1 px-2.5 py-1 text-xs">
                    <Package className="h-3.5 w-3.5" /> Out of stock
                  </Badge>
                ) : lowStock ? (
                  <Badge
                    variant="outline"
                    className="gap-1 border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs text-amber-700 dark:text-amber-400"
                  >
                    <AlertTriangle className="h-3.5 w-3.5" /> Only {product.stock} left
                  </Badge>
                ) : (
                  <Badge
                    variant="outline"
                    className="gap-1 border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-xs text-emerald-700 dark:text-emerald-400"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> In stock ({product.stock})
                  </Badge>
                )}
              </div>
            </div>

            {/* Blurb */}
            {product.blurb && (
              <p className="mt-4 text-sm leading-relaxed text-muted-foreground">{product.blurb}</p>
            )}

            {/* Quick Specs */}
            {specEntries.length > 0 && (
              <>
                <Separator className="my-4" />
                <div>
                  <p className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    <Tag className="h-3.5 w-3.5" /> Quick Details
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {specEntries.map(([k, v]) => (
                      <div
                        key={k}
                        className="rounded-xl border border-border/70 bg-surface-muted/40 px-3 py-2"
                      >
                        <p className="text-[11px] text-muted-foreground">{k}</p>
                        <p className="truncate text-xs font-semibold text-foreground" title={v}>
                          {v}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {/* Primary Actions */}
            <div className="mt-6 flex flex-col gap-2.5">
              <Button
                variant="hero"
                size="lg"
                className="w-full"
                disabled={!inStock}
                onClick={() => {
                  addItem(product, 1);
                  toast.success(`${product.name} added to cart`);
                }}
              >
                <ShoppingCart className="h-4 w-4" />
                {inStock ? "Add to Cart" : "Currently Out of Stock"}
              </Button>

              <div className="grid grid-cols-2 gap-2.5">
                <Button asChild variant="outline" size="lg" className="w-full">
                  <a
                    href={whatsappLink(createProductEnquiry(product))}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <MessageCircle className="h-4 w-4 text-emerald-600" /> WhatsApp
                  </a>
                </Button>

                <Button asChild variant="secondary" size="lg" className="w-full">
                  <Link to="/product/$slug" params={{ slug: product.slug }}>
                    Full Details <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </div>
            </div>

            {/* Trust Footer */}
            <div className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 border-t border-border pt-4 text-[11px] text-muted-foreground">
              <span className="flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-primary" /> 100% Authentic
              </span>
              <span className="flex items-center gap-1">
                <Truck className="h-3.5 w-3.5 text-primary" /> Same-day Accra delivery
              </span>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
