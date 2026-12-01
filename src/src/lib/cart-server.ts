// FILE: src/lib/cart-server.ts
// Cart availability = RetailERP on-hand minus the units website orders are already holding
// (see lib/inventory/order-inventory.ts). Prices and stock still come from RetailERP data.
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { getErpConnection, getWebConnection } from "@/lib/db";
import { CART_COOKIE, cookieOptions, getCustomerSession } from "@/lib/auth";
import { computeTotals, type CartLine, type CartTotals, type CouponLike } from "@/lib/pricing";
import { CartModel, CouponModel, WishlistModel } from "@/models/web/commerce.models";
import { getBarcodeLabels, getMasterData, getSite } from "@/repositories";
import { barcodeProductToProduct, isDecimalUnit, stockStatus } from "@/lib/erp-mapping";
import { withErpEcommerceQuantityOverrides } from "@/lib/admin/erp-ecommerce-catalog";
import { committedStockByBarcode } from "@/lib/inventory/order-inventory";
import type { Product } from "@/domain/types";

export interface CartView {
  token: string;
  lines: CartLine[];
  unavailable: { sku: string; qty: number }[];
  couponCode?: string;
  totals: CartTotals;
}

async function getBarcodeProduct(sku: string) {
  const [item] = await withErpEcommerceQuantityOverrides(
    await getErpConnection(),
    await getBarcodeLabels().getByBarcodes([sku]),
  );
  if (!item) return null;
  return barcodeProductToProduct(item);
}

/**
 * [INVENTORY] RetailERP is the authority for physical stock, and the website never writes to it.
 * Availability therefore has to be on-hand minus what website orders are already holding, or the
 * same last piece could be sold twice before the ERP's own sales flow catches up.
 */
export async function applyHeldStock(products: Product[]): Promise<Product[]> {
  if (!products.length) return products;
  const keys = products.flatMap((product) => [product.sku, product.barcode ?? ""]).filter(Boolean);
  const held = await committedStockByBarcode(keys);
  return products.map((product) => {
    const committed = held.get(product.sku) ?? (product.barcode ? held.get(product.barcode) : undefined) ?? 0;
    if (!committed) return product;
    const qty = Math.max(0, Math.round((product.stock.qty - committed) * 1000) / 1000);
    return { ...product, stock: { ...product.stock, qty, status: stockStatus(qty) }, isActive: qty > 0 };
  });
}

const THIRTY_DAYS = 60 * 60 * 24 * 30;

/** Guest cart token lives in an httpOnly cookie; on login the cart is merged onto the customer. */
export async function getCartToken(create = true): Promise<string | null> {
  try {
    const jar = await cookies();
    let token = jar.get(CART_COOKIE)?.value;
    if (!token && create) {
      token = randomBytes(24).toString("hex");
      try {
        jar.set(CART_COOKIE, token, cookieOptions(THIRTY_DAYS));
      } catch {
        /* called from a server component render — cookie will be set on the next mutation */
      }
    }
    return token ?? null;
  } catch {
    return null;
  }
}

interface RawCart {
  items: { sku: string; qty: number }[];
  couponCode?: string | null;
  customerId?: unknown;
}

async function rawCart(token: string) {
  const M = CartModel(await getWebConnection());
  const session = await getCustomerSession();
  let cart = (await M.findOne({ token }).lean()) as RawCart | null;
  if (!cart) {
    await M.create({ token, customerId: session?.sub, items: [] });
    cart = { items: [], customerId: session?.sub };
  } else if (session && cart.customerId == null) {
    await M.updateOne({ token }, { $set: { customerId: session.sub } });
  }
  return { M, cart };
}

export async function loadCoupon(code?: string | null): Promise<CouponLike | null> {
  if (!code) return null;
  const M = CouponModel(await getWebConnection());
  const c = await M.findOne({ code: code.toUpperCase() }).lean();
  if (!c) return null;
  return {
    code: c.code,
    type: c.type as CouponLike["type"],
    value: c.value,
    minCart: c.minCart,
    maxDiscount: c.maxDiscount,
    applicableCategories: c.applicableCategories,
    validFrom: c.validFrom,
    validTo: c.validTo,
    isActive: c.isActive,
    usageLimit: c.usageLimit,
    usedCount: c.usedCount,
  };
}

/** Hydrate cart items with live product data (price & stock always come from master data). */
export async function getCartView(token?: string | null): Promise<CartView> {
  const t = token ?? (await getCartToken());
  const settings = await getSite().settings();
  const shipping = {
    freeShippingAbove: settings.commerce?.freeShippingAbove ?? 4999,
    shippingCharge: settings.commerce?.shippingCharge ?? 149,
  };
  if (!t) return { token: "", lines: [], unavailable: [], totals: computeTotals([], { shipping }) };

  const { cart } = await rawCart(t);
  const items = cart.items ?? [];
  const products = items.length ? await applyHeldStock(await getMasterData().products.getBySkus(items.map((i) => i.sku), { skipCache: true })) : [];
  const bySku = new Map(products.map((p) => [p.sku, p]));
  const missingSkus = items.map((item) => item.sku).filter((sku) => !bySku.has(sku));
  const rawBarcodeProducts = missingSkus.length
    ? await getBarcodeLabels().getByBarcodes(missingSkus)
    : [];
  const barcodeProducts = rawBarcodeProducts.length
    ? await applyHeldStock(
        (await withErpEcommerceQuantityOverrides(await getErpConnection(), rawBarcodeProducts))
          .map(barcodeProductToProduct),
      )
    : [];
  for (const item of barcodeProducts) bySku.set(item.barcode ?? item.sku, item);
  const lines: CartLine[] = [];
  const unavailable: { sku: string; qty: number }[] = [];
  for (const it of items) {
    const p = bySku.get(it.sku);
    if (!p || !p.isActive || p.stock.qty <= 0) unavailable.push({ sku: it.sku, qty: it.qty });
    else lines.push({ sku: it.sku, qty: Math.min(it.qty, p.stock.qty), product: p });
  }
  const coupon = await loadCoupon(cart.couponCode);
  const totals = computeTotals(lines, { coupon, shipping });
  return { token: t, lines, unavailable, couponCode: cart.couponCode ?? undefined, totals };
}

export async function addToCart(sku: string, qty = 1, tokenOverride?: string): Promise<CartView> {
  const token = tokenOverride ?? (await getCartToken())!;
  const raw = (await getMasterData().products.getBySku(sku, { skipCache: true })) ?? (await getBarcodeProduct(sku));
  const product = raw ? (await applyHeldStock([raw]))[0] : null;
  if (!product || !product.isActive) {
    if (product && product.stock.qty <= 0) {
      throw Object.assign(new Error("This item is out of stock"), { status: 409, code: "OUT_OF_STOCK" });
    }
    throw Object.assign(new Error("Product not available"), { status: 404, code: "NOT_FOUND" });
  }
  if (product.stock.qty <= 0) {
    throw Object.assign(new Error("This item is out of stock"), { status: 409, code: "OUT_OF_STOCK" });
  }

  const isDecimal = isDecimalUnit(product.uom, product.uomType);
  const unitLabel = isDecimal ? "Mtr" : "Pc(s)";

  if (!isDecimal) {
    if (!Number.isInteger(qty) || qty < 1) {
      throw Object.assign(
        new Error("This product is sold in pieces (Pc) and can only be purchased in whole numbers."),
        { status: 400, code: "INVALID_QUANTITY" },
      );
    }
  } else {
    if (qty < 0.5) {
      throw Object.assign(
        new Error("Minimum order quantity for this fabric is 0.5 Mtr."),
        { status: 400, code: "INVALID_QUANTITY" },
      );
    }
  }

  const { M, cart } = await rawCart(token);
  const existing = (cart.items ?? []).find((i) => i.sku === sku);
  const currentInCart = existing?.qty ?? 0;

  if (currentInCart >= product.stock.qty) {
    throw Object.assign(
      new Error(`You already have all available quantity (${product.stock.qty} ${unitLabel}) in your bag`),
      { status: 409, code: "STOCK_EXCEEDED" },
    );
  }

  const requestedTotal = Math.round((currentInCart + qty) * 1000) / 1000;
  if (requestedTotal > product.stock.qty) {
    const remaining = Math.round((product.stock.qty - currentInCart) * 1000) / 1000;
    throw Object.assign(
      new Error(`Only ${product.stock.qty} ${unitLabel} available in stock (${remaining} more can be added)`),
      { status: 409, code: "INSUFFICIENT_STOCK" },
    );
  }

  const newQty = requestedTotal;
  if (existing) {
    await M.updateOne({ token, "items.sku": sku }, { $set: { "items.$.qty": newQty, lastActivityAt: new Date() } });
  } else {
    await M.updateOne({ token }, { $push: { items: { sku, qty: newQty, addedAt: new Date() } }, $set: { lastActivityAt: new Date() } });
  }
  return getCartView(token);
}

export async function setCartQty(sku: string, qty: number, tokenOverride?: string, position?: number): Promise<CartView> {
  const token = tokenOverride ?? (await getCartToken())!;
  const { M, cart } = await rawCart(token);
  if (qty <= 0) {
    await M.updateOne({ token }, { $pull: { items: { sku } }, $set: { lastActivityAt: new Date() } });
  } else {
    const raw = (await getMasterData().products.getBySku(sku, { skipCache: true })) ?? (await getBarcodeProduct(sku));
    const product = raw ? (await applyHeldStock([raw]))[0] : null;
    const available = product?.stock.qty ?? 0;
    if (available <= 0) {
      await M.updateOne({ token }, { $pull: { items: { sku } }, $set: { lastActivityAt: new Date() } });
      throw Object.assign(new Error("This item is now out of stock and was removed from your bag"), { status: 409, code: "OUT_OF_STOCK" });
    }

    const isDecimal = isDecimalUnit(product?.uom, product?.uomType);
    const unitLabel = isDecimal ? "Mtr" : "Pc(s)";

    if (!isDecimal) {
      if (!Number.isInteger(qty) || qty < 1) {
        throw Object.assign(
          new Error("This product is sold in pieces (Pc) and can only be purchased in whole numbers."),
          { status: 400, code: "INVALID_QUANTITY" },
        );
      }
    } else {
      if (qty < 0.5) {
        throw Object.assign(
          new Error("Minimum order quantity for this fabric is 0.5 Mtr."),
          { status: 400, code: "INVALID_QUANTITY" },
        );
      }
    }

    const roundedQty = Math.round(qty * 1000) / 1000;
    if (roundedQty > available) {
      await M.updateOne({ token, "items.sku": sku }, { $set: { "items.$.qty": available, lastActivityAt: new Date() } });
      throw Object.assign(
        new Error(`Only ${available} ${unitLabel} available in stock. Quantity updated to maximum available.`),
        { status: 409, code: "INSUFFICIENT_STOCK" },
      );
    }
    // Undo re-adds a line that was just pulled. `position` restores it where it was;
    // without it the item is appended like a normal add.
    const exists = (cart.items ?? []).some((item) => item.sku === sku);
    if (exists) {
      await M.updateOne({ token, "items.sku": sku }, { $set: { "items.$.qty": roundedQty, lastActivityAt: new Date() } });
    } else if (position != null) {
      // Only Undo re-adds a missing line. A stale quantity update (no position) must not
      // resurrect a line that another action just removed.
      const lineCount = (cart.items ?? []).length;
      const insertAt = Math.max(0, Math.min(Math.trunc(position), lineCount));
      await M.updateOne(
        { token },
        {
          $push: { items: { $each: [{ sku, qty: roundedQty, addedAt: new Date() }], $position: insertAt } },
          $set: { lastActivityAt: new Date() },
        },
      );
    }
  }
  return getCartView(token);
}

export async function applyCoupon(code: string | null): Promise<CartView> {
  const token = (await getCartToken())!;
  const { M } = await rawCart(token);
  if (!code) {
    await M.updateOne({ token }, { $unset: { couponCode: 1 } });
    return getCartView(token);
  }
  const coupon = await loadCoupon(code);
  if (!coupon) throw Object.assign(new Error("Coupon not found"), { status: 404, code: "COUPON_NOT_FOUND" });
  await M.updateOne({ token }, { $set: { couponCode: coupon.code } });
  const view = await getCartView(token);
  if (view.totals.couponError) {
    await M.updateOne({ token }, { $unset: { couponCode: 1 } });
    throw Object.assign(new Error(view.totals.couponError), { status: 422, code: "COUPON_INVALID" });
  }
  return view;
}

export async function clearCart(token: string) {
  const M = CartModel(await getWebConnection());
  await M.updateOne({ token }, { $set: { items: [] }, $unset: { couponCode: 1 } });
}

/* ---------- Wishlist (same token strategy) ---------- */

export async function getWishlistSkus(): Promise<string[]> {
  const token = await getCartToken(false);
  const session = await getCustomerSession();
  if (!token && !session) return [];
  const M = WishlistModel(await getWebConnection());
  // [FIX] was findOne(): returned only one of several wishlist docs. Now merges all docs of the customer. Skip token when null.
  const found = await M.find(session ? { $or: [{ customerId: session.sub }, ...(token ? [{ token }] : [])] } : { token }).lean();
  return [...new Set(found.flatMap((d) => d.skus ?? []))];
}

export async function toggleWishlist(sku: string): Promise<string[]> {
  const token = (await getCartToken())!;
  const session = await getCustomerSession();
  const M = WishlistModel(await getWebConnection());
  const q = session ? { $or: [{ customerId: session.sub }, { token }] } : { token };
  // [FIX] was findOne(q): toggled only one doc. Now reads all matching docs, toggles on the merged list.
  const found = await M.find(q);
  const doc = found.find((d) => d.token === token) ?? found[0];
  if (!doc) {
    await M.create({ token, customerId: session?.sub, skus: [sku] });
    return [sku];
  }
  const all = [...new Set(found.flatMap((d) => d.skus))];
  const has = all.includes(sku);
  const skus = has ? all.filter((s) => s !== sku) : [...all, sku];
  await M.updateOne({ _id: doc._id }, { $set: { skus, ...(session ? { customerId: session.sub } : {}) } });
  const extra = found.filter((d) => d !== doc).map((d) => d._id);
  if (extra.length) await M.deleteMany({ _id: { $in: extra } });
  return skus;
}
