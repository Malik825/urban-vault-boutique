import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Maximize2, X, ZoomIn, ZoomOut } from "lucide-react";
import { optimizeImageUrl } from "@/lib/image";

interface ProductImageMagnifierProps {
  images: string[];
  activeIndex: number;
  onSelectIndex: (index: number) => void;
  alt: string;
}

const LENS_SIZE = 184;
const ZOOM_LEVEL = 2.6;

export function ProductImageMagnifier({
  images,
  activeIndex,
  onSelectIndex,
  alt,
}: ProductImageMagnifierProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [isHovering, setIsHovering] = useState(false);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({ w: 1, h: 1 });
  const [cursor, setCursor] = useState({ x: 0, y: 0, width: 480, height: 480 });
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxZoom, setLightboxZoom] = useState(1);
  const [lightboxOrigin, setLightboxOrigin] = useState({ x: 50, y: 50 });

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightboxOpen(false);
      else if (e.key === "ArrowLeft") cycleImage(-1);
      else if (e.key === "ArrowRight") cycleImage(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightboxOpen, activeIndex, images.length]);

  const safeImages = images.length > 0 ? images : ["/logo.jpg"];
  const currentRaw = safeImages[activeIndex] ?? safeImages[0] ?? "/logo.jpg";
  const displaySrc = optimizeImageUrl(currentRaw, 900, 82);
  const zoomSrc = optimizeImageUrl(currentRaw, 1600, 90);

  function updateCursor(clientX: number, clientY: number) {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, clientX - rect.left));
    const y = Math.max(0, Math.min(rect.height, clientY - rect.top));
    setCursor({ x, y, width: rect.width, height: rect.height });
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType !== "mouse") return;
    updateCursor(e.clientX, e.clientY);
    if (!isHovering) setIsHovering(true);
  }

  function handlePointerEnter(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType !== "mouse") return;
    updateCursor(e.clientX, e.clientY);
    setIsHovering(true);
  }

  function handlePointerLeave() {
    setIsHovering(false);
  }

  function openLightbox() {
    setLightboxZoom(1);
    setLightboxOrigin({ x: 50, y: 50 });
    setLightboxOpen(true);
  }

  function cycleImage(delta: number) {
    const next = (activeIndex + delta + safeImages.length) % safeImages.length;
    onSelectIndex(next);
    setLightboxZoom(1);
  }

  // Clamp lens position slightly inside container bounds for clean framing
  const halfLens = LENS_SIZE / 2;
  const lensLeft = Math.max(-16, Math.min(cursor.width - LENS_SIZE + 16, cursor.x - halfLens));
  const lensTop = Math.max(-16, Math.min(cursor.height - LENS_SIZE + 16, cursor.y - halfLens));

  // Compute exact object-cover rendered dimensions so zoomed loupe has zero aspect distortion
  const imgRatio = naturalSize.w / Math.max(1, naturalSize.h);
  const boxRatio = cursor.width / Math.max(1, cursor.height);
  const renderedW = imgRatio > boxRatio ? cursor.height * imgRatio : cursor.width;
  const renderedH = imgRatio > boxRatio ? cursor.height : cursor.width / Math.max(0.01, imgRatio);
  const offsetX = (cursor.width - renderedW) / 2;
  const offsetY = (cursor.height - renderedH) / 2;

  const bgWidth = renderedW * ZOOM_LEVEL;
  const bgHeight = renderedH * ZOOM_LEVEL;
  const bgPosX = -((cursor.x - offsetX) * ZOOM_LEVEL - halfLens);
  const bgPosY = -((cursor.y - offsetY) * ZOOM_LEVEL - halfLens);

  return (
    <>
      <div className="animate-fade-in">
        {/* Main Image Stage with Magnifier Loupe */}
        <div
          ref={containerRef}
          onPointerEnter={handlePointerEnter}
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
          onClick={openLightbox}
          role="button"
          tabIndex={0}
          aria-label={`Inspect ${alt} — hover to magnify or click to zoom fullscreen`}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              openLightbox();
            }
          }}
          className="group relative overflow-hidden rounded-3xl border border-border bg-surface-muted h-[380px] sm:h-[480px] flex items-center justify-center cursor-zoom-in select-none"
        >
          <img
            ref={imgRef}
            src={displaySrc}
            alt={alt}
            width={900}
            height={900}
            fetchPriority="high"
            decoding="sync"
            draggable={false}
            onLoad={(e) => {
              const img = e.currentTarget;
              if (img.naturalWidth && img.naturalHeight) {
                setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
              }
            }}
            className="w-full h-full object-cover object-center transition-transform duration-300"
          />

          {/* Floating Circular Magnifier Loupe (Desktop Mouse Hover) */}
          {isHovering && (
            <div
              aria-hidden="true"
              className="pointer-events-none hidden md:block absolute z-20 rounded-full border-2 border-white/90 shadow-[0_14px_38px_rgba(0,0,0,0.42)] ring-1 ring-black/15"
              style={{
                width: `${LENS_SIZE}px`,
                height: `${LENS_SIZE}px`,
                left: `${lensLeft}px`,
                top: `${lensTop}px`,
                backgroundImage: `url("${zoomSrc}")`,
                backgroundRepeat: "no-repeat",
                backgroundSize: `${bgWidth}px ${bgHeight}px`,
                backgroundPosition: `${bgPosX}px ${bgPosY}px`,
                backgroundColor: "var(--muted)",
              }}
            />
          )}

          {/* Subtle Zoom Hint Badge */}
          <div
            className={`pointer-events-none absolute bottom-3.5 right-3.5 z-10 inline-flex items-center gap-1.5 rounded-full bg-black/65 px-3 py-1.5 text-[11px] font-medium text-white backdrop-blur-sm transition-opacity duration-200 ${
              isHovering ? "opacity-0" : "opacity-90 group-hover:opacity-100"
            }`}
          >
            <ZoomIn className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Hover to magnify · Click to expand</span>
            <span className="md:hidden">Tap to zoom</span>
          </div>

          {/* Expand Icon Button */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openLightbox();
            }}
            aria-label="Open fullscreen zoom view"
            className="absolute top-3.5 right-3.5 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-background/85 text-foreground shadow-sm border border-border/60 backdrop-blur-sm transition hover:bg-background"
          >
            <Maximize2 className="h-4 w-4" />
          </button>
        </div>

        {/* Thumbnails */}
        {safeImages.length > 1 && (
          <div className="mt-3 flex gap-3 overflow-x-auto pb-1">
            {safeImages.map((im: string, i: number) => (
              <button
                key={i}
                type="button"
                onClick={() => onSelectIndex(i)}
                aria-label={`View image ${i + 1}`}
                className={`shrink-0 overflow-hidden rounded-xl border-2 transition-colors ${
                  activeIndex === i ? "border-primary" : "border-border hover:border-primary/40"
                }`}
              >
                <img
                  src={optimizeImageUrl(im, 160, 75)}
                  alt=""
                  loading="lazy"
                  width={80}
                  height={80}
                  className="h-20 w-20 object-cover"
                />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Fullscreen Interactive Zoom Lightbox */}
      {lightboxOpen && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-black/92 backdrop-blur-md"
          onClick={() => setLightboxOpen(false)}
        >
          {/* Top Bar */}
          <div
            className="flex items-center justify-between px-4 py-3 sm:px-6 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{alt}</p>
              <p className="text-[11px] text-white/65">
                {activeIndex + 1} / {safeImages.length} · {Math.round(lightboxZoom * 100)}% zoom
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setLightboxZoom((z) => Math.max(1, Number((z - 0.75).toFixed(2))))}
                disabled={lightboxZoom <= 1}
                aria-label="Zoom out"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-40"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setLightboxZoom((z) => Math.min(3.25, Number((z + 0.75).toFixed(2))))}
                disabled={lightboxZoom >= 3.25}
                aria-label="Zoom in"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-40"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                aria-label="Close zoom view"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Zoomable Stage */}
          <div
            className="relative flex-1 flex items-center justify-center overflow-hidden px-4 pb-6"
            onClick={(e) => e.stopPropagation()}
          >
            {safeImages.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => cycleImage(-1)}
                  aria-label="Previous image"
                  className="absolute left-3 sm:left-6 z-20 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 backdrop-blur-sm"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() => cycleImage(1)}
                  aria-label="Next image"
                  className="absolute right-3 sm:right-6 z-20 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 backdrop-blur-sm"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </>
            )}

            <div
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const x = ((e.clientX - rect.left) / rect.width) * 100;
                const y = ((e.clientY - rect.top) / rect.height) * 100;
                setLightboxOrigin({ x, y });
                setLightboxZoom((z) => (z > 1 ? 1 : 2.25));
              }}
              onMouseMove={(e) => {
                if (lightboxZoom <= 1) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
                const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
                setLightboxOrigin({ x, y });
              }}
              className={`relative max-h-[78vh] max-w-[92vw] overflow-hidden rounded-2xl ${
                lightboxZoom > 1 ? "cursor-zoom-out" : "cursor-zoom-in"
              }`}
            >
              <img
                src={zoomSrc}
                alt={alt}
                draggable={false}
                className="max-h-[78vh] max-w-[92vw] object-contain transition-transform duration-150"
                style={{
                  transform: `scale(${lightboxZoom})`,
                  transformOrigin: `${lightboxOrigin.x}% ${lightboxOrigin.y}%`,
                }}
              />
            </div>
          </div>

          {/* Bottom Thumbnail Strip */}
          {safeImages.length > 1 && (
            <div
              className="flex items-center justify-center gap-2 px-4 pb-5 overflow-x-auto"
              onClick={(e) => e.stopPropagation()}
            >
              {safeImages.map((im, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    onSelectIndex(i);
                    setLightboxZoom(1);
                  }}
                  className={`h-14 w-14 shrink-0 overflow-hidden rounded-lg border-2 transition ${
                    activeIndex === i ? "border-white" : "border-white/25 opacity-65 hover:opacity-100"
                  }`}
                >
                  <img
                    src={optimizeImageUrl(im, 140, 75)}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}
