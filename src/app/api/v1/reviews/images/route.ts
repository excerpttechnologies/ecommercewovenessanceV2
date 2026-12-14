import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { NextRequest } from "next/server";
import { fail, handler, ok } from "@/lib/api/response";
import { env } from "@/lib/env";
import { isSafeUploadSegment, sniffProductImageType, PRODUCT_IMAGE_TYPES } from "@/lib/product-upload";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = handler(async (req: NextRequest) => {
  let form: FormData;

  try {
    form = await req.formData();
  } catch {
    return fail("BAD_FORM", "Upload must use multipart/form-data", 400);
  }

  const sku = String(form.get("sku") ?? "").trim();
  const files = form.getAll("files");

  if (!isSafeUploadSegment(sku)) {
    return fail("VALIDATION_ERROR", "Invalid product code", 422);
  }

  if (!files.length || files.length > 5) {
    return fail("VALIDATION_ERROR", "Choose between 1 and 5 photos", 422);
  }

  const root = path.resolve(process.cwd(), env.UPLOAD_ROOT);
  const directory = path.join(root, "reviews", sku.toLowerCase());
  await mkdir(directory, { recursive: true });

  const urls: string[] = [];
  const maxBytes = Math.min(env.IMAGE_MAX_MB, 5) * 1024 * 1024;

  for (const entry of files) {
    if (typeof entry === "string" || typeof entry.arrayBuffer !== "function") {
      return fail("INVALID_FILE", "Invalid image upload", 422);
    }

    const bytes = new Uint8Array(await entry.arrayBuffer());

    if (!bytes.length || bytes.length > maxBytes) {
      return fail("FILE_SIZE", "Each photo must be under 5 MB", 413);
    }

    const mime = sniffProductImageType(bytes);
    if (!mime || (entry.type && entry.type !== mime && !(entry.type === "image/jpg" && mime === "image/jpeg"))) {
      return fail("INVALID_IMAGE", "Only valid JPEG, PNG and WebP photos are allowed", 415);
    }

    const filename = `${randomUUID()}.${PRODUCT_IMAGE_TYPES[mime]}`;
    await writeFile(path.join(directory, filename), bytes, { flag: "wx" });

    urls.push(
      `/api/v1/uploads/reviews/${encodeURIComponent(sku.toLowerCase())}/${filename}`,
    );
  }

  return ok({ images: urls });
});
