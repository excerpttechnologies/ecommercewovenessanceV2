const ERP_MEDIA_BASE = "https://erp.wovenessence.in";
const BARCODE_FILE_NAME = /^\d{1,2}[A-Za-z]\d{3,6}$/i;

export function formatImageUrl(src?: string | null): string | undefined {
  if (!src || typeof src !== "string") return undefined;
  const s = src.trim();
  if (!s) return undefined;
  if (/^https?:\/\//i.test(s)) return s;
  if (s.startsWith("//")) return `https:${s}`;
  if (s.startsWith("/")) return `${ERP_MEDIA_BASE}${s}`;
  return `${ERP_MEDIA_BASE}/${s}`;
}

export function imageBelongsToBarcode(src: string, barcode: string): boolean {
  const stem = String(src || "").split(/[?#]/)[0].split("/").pop()?.replace(/\.[a-z0-9]+$/i, "");
  if (!stem) return false;
  if (!BARCODE_FILE_NAME.test(stem)) return true;
  return barcode.toLowerCase() === stem.toLowerCase();
}

/**
 * ERP uploads (/api/files/<hash>.jpg) that are one shared "default" picture used by many
 * different products (found by scanning the live storefront, 9 Dec 2026). They are not any
 * product's own photo, so they must never be shown as one.
 */
const SHARED_ERP_UPLOADS = new Set([
  "3db8726e22f4a60903bd27238009c2f83163f738387de2752d05998ecc4b41cd",
  "188ceae1a758f8fa52e03252dc952568c9c2343091301118b723bfe09cc58dd0",
  "db14329f0210c7479f5e20e9d0a136786a03cd638d0bb9cc22269f6d38d39cb8",
  "7453a8dc53f79478a89b2de65dad894e9f5e31e467f3fab5e8678a865d7081e6",
  "9f6f4bda0ec7d0b71a66a05992ae67be86972677d83c9e83e0e0c7289276490c",
]);

/**
 * Strict "is this the product's OWN photo?" check.
 *  - Files in the ERP barcode image folder (/august_8A_images/) or a DigitalOcean Spaces bucket are
 *    named after a barcode, so the file name must be this product's barcode (an optional _1 / -2
 *    view suffix is allowed). A different name is another product's picture or a shared default.
 *  - ERP uploads (/api/files/<hash>) are accepted unless they are a known shared default.
 *  - Anything else (website-admin uploads, data URIs) is accepted.
 */
export function isOwnProductImage(src: string, barcode: string): boolean {
  const code = String(barcode || "").trim().toLowerCase();
  if (!src || !code) return false;
  let host = "";
  let path = String(src).split(/[?#]/)[0];
  try {
    const url = new URL(src, "https://placeholder.invalid");
    host = url.hostname.toLowerCase();
    path = url.pathname;
  } catch {
    // keep the raw path
  }
  const lowerPath = path.toLowerCase();
  let file = lowerPath.split("/").pop() ?? "";
  try {
    file = decodeURIComponent(file);
  } catch {
    // keep as is
  }
  const stem = file.replace(/\.[a-z0-9]+$/i, "");

  if (lowerPath.includes("/api/files/")) return !SHARED_ERP_UPLOADS.has(stem);

  const isBarcodeStorage = lowerPath.includes("/august_8a_images/") || host.endsWith(".digitaloceanspaces.com");
  if (!isBarcodeStorage) return true;

  if (stem === code) return true;
  return stem.startsWith(code) && /^[-_ ]\d{1,2}$/.test(stem.slice(code.length));
}
