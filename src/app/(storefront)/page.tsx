import type { Metadata } from "next";

export const revalidate = 60;
import type { CategoryNode } from "@/domain/types";
import { getMasterData, getSite } from "@/repositories";
import { collectionToListParams } from "@/repositories/web/site.repository";
import { getSettings } from "@/lib/site-data";
import { ERP_CATEGORY_TITLES, getErpFilterChips, getErpHomeSections, type StorefrontCategoryGroup } from "@/lib/barcode-image-series";
import { HeroCarousel } from "@/components/home/hero-carousel";
import { CuratedCollections } from "@/components/home/curated-collections";
import { CategoryTiles, ChipStrip, HelpJump, HomeSeoContent, InstagramStrip, LifestyleBanners, Newsletter, ProductSection, SupportPanel, Testimonials, TrustBadges } from "@/components/home/sections";
import { JsonLd } from "@/components/seo/json-ld";
import { DEFAULT_DESCRIPTION, DEFAULT_KEYWORDS, DEFAULT_OG_IMAGE, DEFAULT_TITLE, OG_DEFAULTS, absoluteUrl, itemListJsonLd, publicImage, storeJsonLd, websiteJsonLd } from "@/lib/seo";
import { getWebConnection } from "@/lib/db";
// import { InstagramCurationModel } from "@/models/web/instagram-curation.model";

import {
  InstagramCurationModel,
  INSTAGRAM_CURATION_GROUP_KEYS,
} from "@/models/web/instagram-curation.model";

const CURATED_ORDER: StorefrontCategoryGroup[] = ["sarees", "fabrics", "plain-fabrics", "dupatta"];
const CURATED_COVERS: Partial<Record<StorefrontCategoryGroup, string>> = {
  sarees: "/curated/sarees.webp",
  fabrics: "/curated/fabrics.webp",
  "plain-fabrics": "/curated/plain-fabrics.webp",
  dupatta: "/curated/dupatta.webp",
};
/** Seeded hero photos that have been retired; banners still pointing at them show the new photo. */
const HERO_IMAGE_REPLACEMENTS: Record<string, { src: string; alt: string }> = {
  "/hero-sarees-courtyard.png": { src: "/hero-golden-heritage.webp", alt: "Woman in a teal and purple Kanchipuram silk saree in a sunlit room" },
};

/** Phone/tablet versions (subject centred, so the narrower crop keeps her in frame), keyed by desktop image. */
const HERO_MOBILE_IMAGES: Record<string, string> = {
  "/hero-pink-silk.png": "/hero-green-silk-mobile.webp",
  "/hero-golden-heritage.webp": "/hero-teal-silk-mobile.webp",
};

/** Fabric pill photos for the common weaves; other fabrics get the lotus badge. */
const FABRIC_THUMBS: [RegExp, string][] = [
  [/banaras/i, "/thumbs/fabric-banarasi.webp"],
  [/plain.*chanderi/i, "/thumbs/fabric-plain-chanderi.webp"],
  [/chanderi/i, "/thumbs/fabric-chanderi.webp"],
  [/gadwal/i, "/thumbs/fabric-gadwal.webp"],
  [/cotton|linen|kasavu/i, "/thumbs/fabric-cotton.webp"],
];
const fabricThumb = (label: string) => FABRIC_THUMBS.find(([rx]) => rx.test(label))?.[1];

const CURATED_TAGLINES:Partial<Record<StorefrontCategoryGroup, string>> = { sarees: "Timeless elegance for every occasion" };

export const metadata: Metadata = {
  // `absolute` skips the "| Woven Essence" template: the brand already leads this title.
  title: { absolute: DEFAULT_TITLE },
  description: DEFAULT_DESCRIPTION,
  keywords: DEFAULT_KEYWORDS,
  alternates: { canonical: "/" },
  openGraph: { ...OG_DEFAULTS, url: "/", title: DEFAULT_TITLE, description: DEFAULT_DESCRIPTION, images: [{ url: DEFAULT_OG_IMAGE, width: 1200, height: 630, alt: "Woven Essence by Temple Fabrics – handloom silk sarees" }] },
};

const fallbackHeroSlides = [
  {
    id: "default-bridal-silk",
    title: "Made for Celebrations",
    subtitle: "Handwoven silk, with details to treasure.",
    ctaLabel: "Explore sarees",
    ctaHref: "/collections/sarees",
    desktop: "/hero-red-silk.png",
    alt: "Bride wearing a red silk saree in a traditional setting",
  },
  {
    id: "default-pink-silk",
    title: "A Tradition to Treasure",
    subtitle: "Beautiful handwoven sarees for every celebration.",
    ctaLabel: "Shop",
    ctaHref: "/collections/sarees",
    desktop: "/hero-pink-silk.png",
    mobile: "/hero-green-silk-mobile.webp",
    alt: "Woman wearing a green silk saree with a red and gold zari border",
  },
  {
    id: "default-gold-silk",
    title: "A Golden Celebration",
    subtitle: "Radiant silk sarees, woven for unforgettable moments.",
    ctaLabel: "Shop",
    ctaHref: "/collections/sarees",
    desktop: "/hero-gold-silk.png",
    alt: "Woman wearing a gold silk saree against a red backdrop",
  },
];

const defaultCategories: CategoryNode[] = [
  { id: "default-sarees", name: "Sarees", slug: "sarees", image: "https://wovenessence.in/images/col-bridal.jpg", sortOrder: 0, isActive: true, children: [] },
  { id: "default-fabrics", name: "Fabrics", slug: "fabrics", image: "https://wovenessence.in/images/col-banarasi.jpg", sortOrder: 1, isActive: true, children: [] },
  { id: "default-plain-fabrics", name: "Plain Fabrics", slug: "plain-fabrics", image: "https://wovenessence.in/images/col-5000.jpg", sortOrder: 2, isActive: true, children: [] },
  { id: "default-dupatta", name: "Dupatta", slug: "dupatta", image: "https://wovenessence.in/images/col-yanai.jpg", sortOrder: 3, isActive: true, children: [] },
];

const categoryImageOverrides: Record<string, string> = {
  sarees: "/categories/sarees.webp",
  fabrics: "/categories/fabrics.webp",
  "plain-fabrics": "/categories/plain-fabrics.webp",
  dupatta: "/categories/dupatta.webp",
};

const extraCategoryCircles = [
  { id: "circle-new", name: "New Arrivals", href: "/collections/sarees?sort=newest", image: "/categories/new-arrivals.webp" },
  { id: "circle-best", name: "Best Sellers", href: "/collections/sarees", image: "/categories/best-sellers.webp" },
];

/** Home page is assembled from admin-orderable homepage sections. */
export default async function Home() {
  const site = getSite();
  const master = getMasterData();
  const [settings, sections, supportSection, heroBanners] = await Promise.all([
    getSettings(),
    site.homepageSections(),
    site.homepageSection("support"),
    site.banners("hero"),
  ]);
  // const homepageSections = (sections.length
  //   ? sections
  //   : [
  //       { key: "categories", title: "Shop by category", subtitle: null, config: {} },
  //       { key: "featuredCollections", title: "Curated collections", subtitle: null, config: {} },
  //     ]);

  const homepageSections = (sections.length
  ? sections
  : [
      { key: "categories", title: "Shop by category", subtitle: null, config: {} },
      { key: "featuredCollections", title: "Curated collections", subtitle: null, config: {} },
    ]);

// Swap only these two homepage sections; all other section positions remain unchanged.
const orderedHomepageSections = [...homepageSections];
const trustIndex = orderedHomepageSections.findIndex((section) => section.key === "trust");
const instagramIndex = orderedHomepageSections.findIndex((section) => section.key === "instagram");

if (trustIndex >= 0 && instagramIndex >= 0) {
  [orderedHomepageSections[trustIndex], orderedHomepageSections[instagramIndex]] =
    [orderedHomepageSections[instagramIndex], orderedHomepageSections[trustIndex]];
}
  const erpHomeLimit = Math.max(1, ...homepageSections.flatMap((section) => {
    if (!["featuredCollections", "newArrivals", "instagram"].includes(section.key)) return [];
    const cfg = (section.config ?? {}) as Record<string, unknown>;
    const limit = Number(cfg.limit ?? 8);
    return [section.key === "newArrivals" ? Math.ceil(limit / 5) * 5 : limit];
  }));
  let erpHomeSectionsPromise: ReturnType<typeof getErpHomeSections> | undefined;
  const getHomeSections = () =>
    (erpHomeSectionsPromise ??= getErpHomeSections(erpHomeLimit));
  const homeContact = settings.contact;
  const configuredHeroSlides = heroBanners
    .filter((banner) => banner.image?.desktop?.trim())
    .map((banner) => {
      const image = banner.image;
      const replacement = HERO_IMAGE_REPLACEMENTS[image?.desktop ?? ""];
      const desktop = replacement?.src ?? image?.desktop ?? "";
      return {
        id: String(banner._id),
        title: banner.title,
        subtitle: banner.subtitle,
        ctaLabel: banner.ctaLabel,
        ctaHref: banner.ctaHref,
        desktop,
        mobile: HERO_MOBILE_IMAGES[desktop] ?? (replacement ? undefined : image?.mobile),
        alt: replacement?.alt ?? image?.alt,
        align: banner.align,
      };
    });
  const hero = (
    <HeroCarousel
      slides={configuredHeroSlides.length ? configuredHeroSlides : fallbackHeroSlides}
    />
  );
  const rendered = await Promise.all(
  orderedHomepageSections.map(async (s) => {
      const cfg = (s.config ?? {}) as Record<string, unknown>;
      const limit = Number(cfg.limit ?? 8);
      switch (s.key) {
        case "hero": {
          return <div key={s.key}>{hero}</div>;
        }
        case "trust":
          return <TrustBadges key={s.key} badges={settings.trustBadges ?? []} />;
        case "categories": {
          // The ERP category pages, never the demo category tree, plus quick links into them.
          const festive = (await getErpFilterChips("occasion").catch(() => [])).find((chip) => /festive/i.test(chip.label));
          return (
            <CategoryTiles
              key={s.key}
              categories={[
                ...defaultCategories.map((category) => ({
                  id: category.id,
                  name: category.name,
                  href: `/collections/${category.slug}`,
                  image: categoryImageOverrides[category.slug] ?? category.image,
                })),
                ...extraCategoryCircles,
                { id: "circle-festive", name: "Festive Collection", href: festive?.href ?? "/collections/sarees", image: "/categories/festive.webp" },
              ]}
              title={s.title}
              subtitle={s.subtitle}
            />
          );
        }
        case "featuredCollections": {
          // ERP categories with published products, with live piece counts.
          // If RetailERP cannot be read, every category is shown with its cover only.
          const erpSections = (await getHomeSections().catch(() => []))
            .map((section) => ({ ...section, items: section.items.slice(0, limit) }))
            .filter((section) => section.items.length);
          const tiles = (erpSections.length ? erpSections.map((section) => section.group) : CURATED_ORDER)
            .filter((group) => CURATED_COVERS[group])
            .sort((a, b) => CURATED_ORDER.indexOf(a) - CURATED_ORDER.indexOf(b))
            .map((group) => {
              const section = erpSections.find((x) => x.group === group);
              return {
                slug: group,
                title: ERP_CATEGORY_TITLES[group],
                tagline: CURATED_TAGLINES[group],
                count: section?.total,
                image: CURATED_COVERS[group]!,
              };
            });
          return <CuratedCollections key={s.key} tiles={tiles} title={s.title} subtitle={s.subtitle} />;
        }
        // case "newArrivals": {
        //   // Newest published ERP products, one row per storefront category.
        //   // Rounded up to a multiple of five so desktop rows (five cards) come out full.
        //   const sectionLimit = Math.ceil(limit / 5) * 5;
        //   const erpSections = (await getHomeSections())
        //     .map((section) => ({ ...section, items: section.items.slice(0, sectionLimit) }))
        //     .filter((section) => section.items.length);
        //   return (
        //     <div key={s.key}>
        //       {erpSections.map((section, index) => (
        //         <ErpProductSection
        //           key={section.group}
        //           title={index === 0 && s.title ? `${s.title} · ${section.title}` : section.title}
        //           subtitle={index === 0 ? s.subtitle : undefined}
        //           collectionSlug={section.group}
        //           items={section.items}
        //         />
        //       ))}
        //     </div>
        //   );
        // }
        case "newArrivals":
  // ERP category product groups are intentionally hidden on the homepage.
  return null;
        case "bestSellers": {
          const r = await master.products.list({ sort: "best_selling", limit, inStock: true });
          return <ProductSection key={s.key} title={s.title ?? "Best sellers"} subtitle={s.subtitle} href="/collections/sarees?sort=best_selling" items={r.items} />;
        }
        case "collection": {
          const col = cfg.slug ? await site.collectionBySlug(String(cfg.slug)) : null;
          if (!col) return null;
          const r = await master.products.list({ ...collectionToListParams(col), limit, inStock: true });
          return <ProductSection key={s.key + col.slug} title={s.title ?? col.name} subtitle={s.subtitle ?? col.description} href={`/collections/${col.slug}`} items={r.items} />;
        }
        case "occasions": {
          const chips = await getErpFilterChips("occasion").catch(() => []);
          return <ChipStrip key={s.key} title={s.title ?? "Shop by occasion"} subtitle={s.subtitle} items={chips.slice(0, 8)} />;
        }
        case "fabrics": {
          const chips = await getErpFilterChips("fabric").catch(() => []);
          return <ChipStrip key={s.key} title={s.title ?? "Shop by fabric"} subtitle={s.subtitle} items={chips.slice(0, 12).map((chip) => ({ ...chip, image: fabricThumb(chip.label) }))} />;
        }
        case "lifestyle":
          return <LifestyleBanners key={s.key} banners={await site.banners("lifestyle")} />;
        case "testimonials":
          return <Testimonials key={s.key} items={await site.testimonials()} title={s.title} subtitle={s.subtitle} />;
        // case "instagram": {
        //   const erpImages = (await getHomeSections().catch(() => []))
        //     .flatMap((section) => section.items.slice(0, limit).flatMap((item) => (item.image ? [item.image] : [])))
        //     .slice(0, 12);
        //   const instagram = settings.social?.instagram || DEFAULT_INSTAGRAM;
        //   return <InstagramStrip key={s.key} handle={instagramHandle(instagram)} href={instagram} images={erpImages.length >= 6 ? erpImages : INSTAGRAM_FALLBACK} />;
        // }


case "instagram": {
  const Model = InstagramCurationModel(await getWebConnection());

  // Load every enabled Instagram group.
  const configs = await Model.find({
    key: { $in: [...INSTAGRAM_CURATION_GROUP_KEYS] },
    enabled: true,
  }).lean();

  const configByKey = new Map(
    configs.map((config) => [config.key, config]),
  );

  // Preserve group order and the product order selected in Admin.
  const instagramSkus = [
    ...new Set(
      INSTAGRAM_CURATION_GROUP_KEYS.flatMap(
        (key) => configByKey.get(key)?.skus ?? [],
      )
        .map((sku) => sku.trim())
        .filter(Boolean),
    ),
  ];

  if (!instagramSkus.length) {
    return null;
  }

  const master = getMasterData();

  const products = await master.products.getBySkus(instagramSkus, {
    skipCache: true,
  });

  // Restore the Admin-selected SKU order.
  const productsBySku = new Map(
    products.map((product) => [
      product.sku.trim().toUpperCase(),
      product,
    ]),
  );

  // const instagramItems = instagramSkus.flatMap((sku) => {
  //   const product = productsBySku.get(sku.toUpperCase());

  //   if (!product) return [];

  //   const image = product.images?.[0]?.trim();

  //   const slug =
  //     product.sku.toUpperCase() === "10A3109"
  //       ? "15-s-vns-10a3109"
  //       : product.slug?.trim();

  //   if (
  //     !product.isActive ||
  //     product.stock.qty <= 0 ||
  //     !image ||
  //     !slug
  //   ) {
  //     return [];
  //   }

  //   return [
  //     {
  //       src: image,
  //       href: `/products/${slug}`,
  //       alt: product.name,
  //     },
  //   ];
  // });


const instagramItems = instagramSkus.flatMap((sku) => {
  const normalizedSku = sku.trim().toUpperCase();
  const product = productsBySku.get(normalizedSku);

  if (!product) {
    console.warn(`[INSTAGRAM] Product not found for SKU: ${normalizedSku}`);
    return [];
  }

  const image = product.images?.[0]?.trim();

  // Use the actual product slug from the database.
  const slug =
    normalizedSku === "10A3109"
      ? "15-s-vns-10a3109"
      : product.slug?.trim();

  if (!product.isActive || product.stock.qty <= 0 || !image || !slug) {
    console.warn(`[INSTAGRAM] Product excluded: ${normalizedSku}`, {
      isActive: product.isActive,
      stock: product.stock.qty,
      hasImage: Boolean(image),
      slug,
    });
    return [];
  }

  return [
    {
      src: image,
      href: `/products/${encodeURIComponent(slug)}`,
      alt: product.name,
    },
  ];
});


  if (!instagramItems.length) {
    return null;
  }

  return (
    <InstagramStrip
      key={s.key}
      items={instagramItems}
    />
  );
}


        case "newsletter":
          return <Newsletter key={s.key} title={s.title} subtitle={s.subtitle} />;
        case "support":
          return <SupportPanel key={s.key} title={s.title} subtitle={s.subtitle} contact={homeContact} settings={settings} whatsappNumber={settings.whatsappNumber} />;
        default:
          return null;
      }
    }),
  );

  return (
    <>
      <JsonLd
        nodes={[
          storeJsonLd(settings),
          websiteJsonLd(),
          {
            "@type": "WebPage",
            "@id": `${absoluteUrl("/")}#webpage`,
            url: absoluteUrl("/"),
            name: DEFAULT_TITLE,
            description: settings.seo?.defaultDescription || DEFAULT_DESCRIPTION,
            inLanguage: "en-IN",
            isPartOf: { "@id": `${absoluteUrl("/")}#website` },
            about: { "@id": `${absoluteUrl("/")}#store` },
            primaryImageOfPage: absoluteUrl(DEFAULT_OG_IMAGE),
            mainEntity: {
              ...itemListJsonLd(CURATED_ORDER.map((group) => ({ name: ERP_CATEGORY_TITLES[group], path: `/collections/${group}`, image: publicImage(CURATED_COVERS[group]) }))),
              name: "Shop by collection",
            },
          },
        ]}
      />
      {/* {!homepageSections.some((section) => section.key === "hero") && hero} */}
      {!orderedHomepageSections.some((section) => section.key === "hero") && hero}
      {rendered}
      <HomeSeoContent settings={settings} />
      {!supportSection && <SupportPanel title="How can we help?" contact={homeContact} settings={settings} whatsappNumber={settings.whatsappNumber} />}
      <HelpJump />
    </>
  );
}
