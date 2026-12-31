import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_GEMINI_MODEL,
  getGeminiModel,
} from "../src/lib/ai-config";
import {
  MAX_VISION_RAW_BYTES,
  detectImageMimeFromBytes,
  formatBytesCompact,
  isAllowedVisionMimeType,
  validateVisionUpload,
} from "../src/lib/food-vision";

test("detectImageMimeFromBytes identifies real JPEG, PNG, and WebP headers", () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);
  const spoofHtml = new Uint8Array([0x3c, 0x68, 0x74, 0x6d, 0x6c, 0x3e, 0x3c, 0x62, 0x6f, 0x64, 0x79, 0x3e]);

  assert.equal(detectImageMimeFromBytes(jpeg), "image/jpeg");
  assert.equal(detectImageMimeFromBytes(png), "image/png");
  assert.equal(detectImageMimeFromBytes(webp), "image/webp");
  assert.equal(detectImageMimeFromBytes(spoofHtml), null);
  assert.equal(detectImageMimeFromBytes(new Uint8Array([0xff, 0xd8])), null);
});

test("validateVisionUpload enforces size, header, MIME, and note bounds", () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
  const spoof = new Uint8Array([0x3c, 0x73, 0x76, 0x67, 0x3e, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
  const oversized = new Uint8Array(MAX_VISION_RAW_BYTES + 1);
  oversized.set(jpeg, 0);

  const ok = validateVisionUpload({ bytes: jpeg, declaredMime: "image/jpeg", note: "  2 rotis  " });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.mimeType, "image/jpeg");
    assert.equal(ok.note, "2 rotis");
  }

  assert.equal(isAllowedVisionMimeType("image/svg+xml"), false);
  assert.equal(validateVisionUpload({ bytes: new Uint8Array(0) }).ok, false);
  assert.equal(validateVisionUpload({ bytes: spoof, declaredMime: "image/jpeg" }).ok, false);
  assert.equal(validateVisionUpload({ bytes: oversized, declaredMime: "image/jpeg" }).ok, false);
  assert.equal(validateVisionUpload({ bytes: jpeg, note: "a".repeat(245) }).ok, false);
});

test("formatBytesCompact and getGeminiModel defaults behave cleanly", () => {
  assert.equal(formatBytesCompact(168_000), "164 KB");
  assert.equal(formatBytesCompact(3_400_000), "3.2 MB");
  assert.equal(formatBytesCompact(0), "0 KB");
  assert.equal(DEFAULT_GEMINI_MODEL, "gemini-3.5-flash-lite");
  assert.ok(getGeminiModel().length > 0);
});
