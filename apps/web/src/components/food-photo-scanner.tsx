"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import {
  AlertCircle,
  Camera,
  ImagePlus,
  Loader2,
  Sparkles,
  X,
} from "lucide-react";
import { estimateMealFromPhotoAction } from "@/app/actions/nutrition";
import { Button } from "@/components/ui/button";
import {
  MAX_VISION_NOTE_LENGTH,
  formatBytesCompact,
} from "@/lib/food-vision";
import {
  compressMealPhoto,
  type CompressedMealPhoto,
} from "@/lib/food-vision-client";
import type { AiFoodDraftItem } from "@/lib/nutrition";

interface FoodPhotoScannerProps {
  aiEnabled: boolean;
  onEstimated: (payload: {
    items: AiFoodDraftItem[];
    model: string;
    mealSummary: string | null;
  }) => void;
}

export function FoodPhotoScanner({
  aiEnabled,
  onEstimated,
}: FoodPhotoScannerProps) {
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const [photo, setPhoto] = useState<CompressedMealPhoto | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isScanning, startScanTransition] = useTransition();

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  function clearPhoto() {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setPhoto(null);
    setPreviewUrl(null);
    setLocalError(null);
    if (galleryInputRef.current) galleryInputRef.current.value = "";
    if (cameraInputRef.current) cameraInputRef.current.value = "";
  }

  async function handleFileSelected(file: File | undefined) {
    if (!file) return;
    setLocalError(null);
    setIsCompressing(true);
    try {
      const compressed = await compressMealPhoto(file);
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
      const nextUrl = URL.createObjectURL(compressed.file);
      setPhoto(compressed);
      setPreviewUrl(nextUrl);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Could not process that photo.";
      setLocalError(message);
    } finally {
      setIsCompressing(false);
      if (galleryInputRef.current) galleryInputRef.current.value = "";
      if (cameraInputRef.current) cameraInputRef.current.value = "";
    }
  }

  function handleScan() {
    if (!photo || !aiEnabled || isScanning) return;
    setLocalError(null);

    const formData = new FormData();
    formData.append("photo", photo.file);
    if (note.trim()) {
      formData.append("note", note.trim());
    }

    startScanTransition(async () => {
      const res = await estimateMealFromPhotoAction(formData);
      if (!res.ok) {
        setLocalError(res.error);
        return;
      }
      onEstimated({
        items: res.items,
        model: res.model,
        mealSummary: res.mealSummary,
      });
      clearPhoto();
      setNote("");
    });
  }

  return (
    <div className="space-y-3 rounded-xl border border-border/90 bg-background/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Camera className="h-4 w-4 text-viora-cyan" />
          <span className="text-xs font-semibold text-foreground">
            Or scan a meal photo
          </span>
        </div>
        <span className="font-mono text-[10px] text-muted-foreground">
          Private &middot; processed in memory, never saved
        </span>
      </div>

      {/* Hidden gallery & camera pickers */}
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aria-label="Upload meal photo"
        className="hidden"
        onChange={(e) => void handleFileSelected(e.target.files?.[0])}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        aria-label="Take meal photo"
        className="hidden"
        onChange={(e) => void handleFileSelected(e.target.files?.[0])}
      />

      {!photo || !previewUrl ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!aiEnabled || isCompressing || isScanning}
            onClick={() => galleryInputRef.current?.click()}
            className="gap-1.5"
          >
            {isCompressing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ImagePlus className="h-3.5 w-3.5 text-viora-cyan" />
            )}
            <span>{isCompressing ? "Preparing..." : "Choose Photo"}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!aiEnabled || isCompressing || isScanning}
            onClick={() => cameraInputRef.current?.click()}
            className="gap-1.5"
          >
            <Camera className="h-3.5 w-3.5 text-viora-emerald" />
            <span>Take Photo</span>
          </Button>
          <span className="text-[11px] text-muted-foreground">
            JPG, PNG, or WebP &middot; auto-compressed before upload
          </span>
        </div>
      ) : (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <div className="relative shrink-0 overflow-hidden rounded-lg border border-border bg-card">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewUrl}
              alt="Selected meal preview"
              className="h-28 w-28 object-cover sm:h-24 sm:w-24"
            />
            <button
              type="button"
              disabled={isScanning}
              onClick={clearPhoto}
              aria-label="Remove meal photo"
              className="absolute top-1 right-1 inline-flex h-6 w-6 items-center justify-center rounded-full border border-border bg-background/90 text-foreground hover:text-viora-coral"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] text-muted-foreground">
              <span>
                {photo.width}&times;{photo.height} px
              </span>
              <span>&middot;</span>
              <span>
                {formatBytesCompact(photo.originalBytes)} &rarr;{" "}
                <strong className="text-viora-emerald">
                  {formatBytesCompact(photo.compressedBytes)}
                </strong>
              </span>
            </div>

            <input
              type="text"
              maxLength={MAX_VISION_NOTE_LENGTH}
              value={note}
              disabled={isScanning}
              onChange={(e) => setNote(e.target.value)}
              placeholder='Optional hint (e.g., "homemade dal, 1 tsp ghee, small bowl")...'
              className="h-9 w-full rounded-lg border border-input bg-background px-3 text-xs outline-none focus:border-ring"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-muted-foreground">
                Review &amp; edit every detected item before logging.
              </span>
              <Button
                type="button"
                size="sm"
                disabled={isScanning || !aiEnabled}
                onClick={handleScan}
                className="gap-1.5"
              >
                {isScanning ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                <span>{isScanning ? "Scanning..." : "Scan Photo"}</span>
              </Button>
            </div>
          </div>
        </div>
      )}

      {localError ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-viora-coral/40 bg-viora-coral/10 px-3 py-2 text-xs text-viora-coral"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{localError}</span>
        </div>
      ) : null}
    </div>
  );
}
