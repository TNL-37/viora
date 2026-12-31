"use client";

import {
  MAX_CLIENT_INPUT_BYTES,
  MAX_VISION_RAW_BYTES,
  isAllowedVisionMimeType,
} from "@/lib/food-vision";

export interface CompressedMealPhoto {
  file: File;
  mimeType: "image/jpeg";
  width: number;
  height: number;
  originalBytes: number;
  compressedBytes: number;
}

const ACCEPTED_EXTENSIONS = /\.(jpe?g|png|webp)$/i;

function canvasToJpegBlob(
  canvas: HTMLCanvasElement,
  quality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Could not encode compressed meal photo."));
          return;
        }
        resolve(blob);
      },
      "image/jpeg",
      quality,
    );
  });
}

function loadHtmlImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Could not read this image. Try a JPG, PNG, or WebP file."));
    };
    img.src = objectUrl;
  });
}

async function decodeDimensions(file: File): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fall back to HTMLImageElement below
    }
  }

  const img = await loadHtmlImage(file);
  return {
    width: img.naturalWidth || img.width,
    height: img.naturalHeight || img.height,
    draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
    cleanup: () => {},
  };
}

/**
 * Downscales and compresses a meal photo to JPEG in browser memory so uploads
 * stay fast, private, and safely under the Server Action size cap.
 */
export async function compressMealPhoto(file: File): Promise<CompressedMealPhoto> {
  const mimeOk = file.type
    ? isAllowedVisionMimeType(file.type)
    : ACCEPTED_EXTENSIONS.test(file.name);

  if (!mimeOk) {
    throw new Error(
      "Please select a JPG, PNG, or WebP photo. (HEIC/GIF/PDF files are not supported.)",
    );
  }

  if (file.size <= 0) {
    throw new Error("That file is empty. Please pick another photo.");
  }

  if (file.size > MAX_CLIENT_INPUT_BYTES) {
    throw new Error("Photo is larger than 15 MB. Please crop or pick a smaller photo.");
  }

  const decoded = await decodeDimensions(file);
  try {
    if (decoded.width <= 0 || decoded.height <= 0) {
      throw new Error("Could not read image dimensions. Try another photo.");
    }

    const attempts: Array<{ maxEdge: number; quality: number }> = [
      { maxEdge: 1024, quality: 0.8 },
      { maxEdge: 768, quality: 0.68 },
      { maxEdge: 640, quality: 0.56 },
    ];

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Your browser could not prepare the image canvas.");
    }

    let bestBlob: Blob | null = null;
    let bestW = decoded.width;
    let bestH = decoded.height;

    for (const attempt of attempts) {
      const scale = Math.min(
        1,
        attempt.maxEdge / Math.max(decoded.width, decoded.height),
      );
      const targetW = Math.max(1, Math.round(decoded.width * scale));
      const targetH = Math.max(1, Math.round(decoded.height * scale));

      canvas.width = targetW;
      canvas.height = targetH;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, targetW, targetH);
      decoded.draw(ctx, targetW, targetH);

      const blob = await canvasToJpegBlob(canvas, attempt.quality);
      bestBlob = blob;
      bestW = targetW;
      bestH = targetH;

      if (blob.size <= 650_000) {
        break;
      }
    }

    if (!bestBlob || bestBlob.size > MAX_VISION_RAW_BYTES) {
      throw new Error(
        "Photo remained too large after compression. Try cropping closer to your plate.",
      );
    }

    const outFile = new File([bestBlob], "meal-photo.jpg", {
      type: "image/jpeg",
    });

    return {
      file: outFile,
      mimeType: "image/jpeg",
      width: bestW,
      height: bestH,
      originalBytes: file.size,
      compressedBytes: outFile.size,
    };
  } finally {
    decoded.cleanup();
  }
}
