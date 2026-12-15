import type { Metadata } from "next";

export const dynamic = "force-dynamic";
import { notFound } from "next/navigation";
import type { BarcodeProduct } from "@/domain/types";
import { getMasterData } from "@/repositories";
import { getSettings } from "@/lib/site-data";
import { applyHeldStock } from "@/lib/cart-server";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { BarcodeProductDetail } from "@/components/product/barcode-product-detail";
import { ProductRail } from "@/components/product/product-rail";
import { Reviews } from "@/components/product/reviews";
import type { ProductOverviewRow } from "@/components/product/info-tabs";
import { COUNTRY_OF_ORIGIN, customerCareFrom, shippingReturnsFrom } from "@/lib/product-info";
import { SectionHeading } from "@/components/ui/section-heading";
import { slugify, toUpperCaseDescription } from "@/lib/utils";
import { formatCategoryDisplayName } from "@/lib/add-on-categories";
import { JsonLd } from "@/components/seo/json-ld";
import { OG_DEFAULTS, absoluteUrl, breadcrumbJsonLd, publicImage } from "@/lib/seo";
import Link from "next/link";
import { ProductViewTracker } from "@/components/product/product-view-tracker";

type ProductPageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ comingSoon?: string; code?: string; name?: string }>;
};

export async function generateMetadata({ params, searchParams }: ProductPageProps): Promise<Metadata> {
  const raw = await getMasterData().products.getBySlug((await params).slug, { skipCache: true });
  const p = raw ? (await applyHeldStock([raw]))[0] : null;
  if (!p || p.stock.qty <= 0) {
    const query = await searchParams;
    if (p) return { title: "Product unavailable", robots: { index: false, follow: true } };
    // Placeholder pages for products without photos stay out of search results.
    const comingSoonCode = query.code;
    if (query.comingSoon === "1" && comingSoonCode) return { title: `Code ${comingSoonCode} — Coming Soon`, robots: { index: false, follow: true } };
    return {};
  }
  const title = `Code ${p.sku}`;
  const description = p.web?.seoDescription ?? p.description.slice(0, 160);
  const images = p.images.map((src) => publicImage(src)).filter((src): src is string => Boolean(src)).slice(0, 1);
  return {
    title,
    description,
    openGraph: { ...OG_DEFAULTS, url: `/products/${p.slug}`, title, description, images },
    twitter: { card: "summary_large_image", title, description, images },
    alternates: { canonical: `/products/${p.slug}` },
  };
}

export default async function ProductPage({ params, searchParams }: ProductPageProps) {
  const master = getMasterData();
  const rawProduct = await master.products.getBySlug((await params).slug, { skipCache: true });
  const product = rawProduct ? (await applyHeldStock([rawProduct]))[0] : null;
  if (!product || product.stock.qty <= 0) {
    if (product) notFound();
    const query = await searchParams;
    if (query.comingSoon !== "1") notFound();
    const comingSoonCode = query.code ?? query.name;
    if (!comingSoonCode) notFound();
    return (
      <div className="mx-auto max-w-site px-4 py-16 sm:px-6">
        <div className="mx-auto max-w-2xl rounded-lg border border-dashed border-line px-6 py-16 text-center">
          <p className="text-xs font-semibold uppercase tracking-wider text-olive">Coming Soon</p>
          <h1 className="mt-3 text-3xl">Code {comingSoonCode}</h1>
          <p className="mt-3 text-sm text-muted">We’re preparing this product for you. Please check back soon.</p>
          <Link href="/collections/sarees" className="mt-6 inline-flex h-10 items-center border border-line px-5 text-xs uppercase tracking-wider hover:border-olive">
            Browse sarees
          </Link>
        </div>
      </div>
    );
  }
  const [settings, related, category] = await Promise.all([
    getSettings(),
    master.products.related(product, 8),
    master.categories.getBySlug(slugify(product.category)),
  ]);

  const displayProductCategory = product.category ? formatCategoryDisplayName(product.category) : "";
  const displayCategoryName = category ? formatCategoryDisplayName(category.name) : "";
  const printDescription = toUpperCaseDescription(product.printDescription?.trim()) || undefined;
  const productDescription = product.description?.trim();
  const internalName = product.name.trim().toUpperCase();
  const cardTitle = product.web?.cardTitle?.trim().toUpperCase();
  const publicDescription =
    productDescription
    && productDescription.toUpperCase() !== printDescription
    && productDescription.toUpperCase() !== internalName
    && productDescription.toUpperCase() !== cardTitle
      ? productDescription
      : undefined;

  // Only fields the product actually carries reach the overview tab.
  const overview: ProductOverviewRow[] = [
    { label: "Product code", value: product.sku },
    { label: "Category", value: displayProductCategory },
    { label: "Fabric / material", value: product.fabric ?? "" },
    { label: "Weave", value: product.weave ?? "" },
    { label: "Craft", value: product.craft ?? "" },
    { label: "Colour", value: product.color ?? "" },
    { label: "Design / pattern", value: product.motif ?? "" },
    { label: "Border", value: product.border ?? "" },
    { label: "Occasion", value: product.occasion.join(", ") },
    { label: "Blouse", value: product.blouseIncluded ? "Blouse piece included" : "" },
    { label: "Length", value: product.dimensions.length ? `${product.dimensions.length} m` : "" },
    { label: "Width", value: product.dimensions.width ? `${product.dimensions.width} inches` : "" },
    { label: "Weight", value: product.dimensions.weight ? `${product.dimensions.weight} g` : "" },
    { label: "Contents", value: product.blouseIncluded ? "1 saree with blouse piece" : "1 piece" },
    { label: "Quantity", value: "1 piece" },
    { label: "Country of origin", value: COUNTRY_OF_ORIGIN },
    { label: "HSN", value: product.pricing.hsnCode ?? "" },
  ].filter((row) => row.value.trim());

  const jsonLd = {
    "@type": "Product",
    "@id": `${absoluteUrl(`/products/${product.slug}`)}#product`,
    name: `Code ${product.sku}`,
    sku: product.sku,
    image: product.images.map((src) => publicImage(src)).filter(Boolean),
    description: product.description,
    brand: { "@type": "Brand", name: settings.storeName },
    ...(displayProductCategory ? { category: displayProductCategory } : {}),
    ...(product.color ? { color: product.color } : {}),
    ...(product.fabric ? { material: product.fabric } : {}),
    offers: {
      "@type": "Offer",
      url: absoluteUrl(`/products/${product.slug}`),
      priceCurrency: "INR",
      price: product.pricing.sellingPrice,
      availability: product.stock.qty > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      itemCondition: "https://schema.org/NewCondition",
    },
  };

  const listPrice = product.pricing.mrp > 0 ? product.pricing.mrp : product.pricing.sellingPrice;
  const offerPrice =
    product.pricing.sellingPrice > 0 && product.pricing.sellingPrice < listPrice
      ? product.pricing.sellingPrice
      : undefined;
  const barcodeItem: BarcodeProduct = {
    id: product.id,
    barcode: product.sku,
    name: product.name,
    slug: product.slug,
    printDescription: printDescription || publicDescription || undefined,
    group: displayProductCategory || undefined,
    qty: product.stock.qty,
    uom: product.uom,
    uomType: product.uomType,
    price: listPrice,
    offerPrice,
    hsnCode: product.pricing.hsnCode,
    gstPercent: product.pricing.gstPercent,
    status: product.stock.qty > 0 ? "IN_STOCK" : "SOLD",
    image: product.images[0],
    images: product.images,
    ecommerce: {
      productType: displayProductCategory || undefined,
      description: publicDescription,
      attributes: {
        ...(product.weave ? { weave: product.weave } : {}),
        ...(product.fabric ? { fabric: product.fabric } : {}),
        ...(product.craft ? { craft: product.craft } : {}),
        ...(product.occasion.length ? { occasion: product.occasion.join(", ") } : {}),
        ...(product.color ? { color: product.color } : {}),
      },
    },
  };
  const categoryTitle = displayCategoryName || displayProductCategory || "Collections";
  const categoryHref = category
    ? `/collections/${category.slug}`
    : displayProductCategory
      ? `/collections/${slugify(product.category)}`
      : "/collections";

  return (
    <div className="mx-auto max-w-site px-4 py-6 sm:px-6">
      <ProductViewTracker sku={product.sku} />
      <JsonLd
        nodes={[
          jsonLd,
          breadcrumbJsonLd([...(category ? [{ name: displayCategoryName, path: `/collections/${category.slug}` }] : []), { name: `Code ${product.sku}`, path: `/products/${product.slug}` }]),
        ]}
      />
      <Breadcrumbs items={[...(category ? [{ label: displayCategoryName, href: `/collections/${category.slug}` }] : []), { label: `Code ${product.sku}` }]} />
      <div className="mt-4">
        <BarcodeProductDetail
          key={`${product.sku}:${product.uomType ?? product.uom ?? ""}:${product.stock.qty}:${product.stock.status}`}
          item={barcodeItem}
          categoryTitle={categoryTitle}
          categoryHref={categoryHref}
          badge={product.isNewArrival ? "New" : undefined}
          overview={overview}
          careInstructions={product.careInstructions}
          silkMark={product.web?.silkMarkCertified ? { certified: true, number: product.web.silkMarkNumber } : null}
          freeShippingAbove={settings.commerce?.freeShippingAbove}
          codEnabled={settings.commerce?.codEnabled !== false}
          customerCare={customerCareFrom(settings)}
          shippingReturns={shippingReturnsFrom(settings)}
        />
      </div>

      <Reviews sku={product.sku} />

      {related.length > 0 && (
        <section className="mt-16">
          <SectionHeading title="You may also like" href={category ? `/collections/${category.slug}` : undefined} />
          <ProductRail items={related} />
        </section>
      )}
    </div>
  );
}
