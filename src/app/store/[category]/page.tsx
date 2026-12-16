import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicCatalog } from "@/components/PublicCatalog";
import { getStoreCategory } from "@/data/categories";
import { siteSection, type SiteSectionHref } from "@/data/site-sections";
import { getSession } from "@/lib/auth/session";
import { gatedMetadata, pageMetadata } from "@/lib/site";

export const dynamic = "force-dynamic";

function sectionHref(slug: string) {
  const href = `/store/${slug}`;
  const section = siteSection(href);
  return section ? (href as SiteSectionHref) : undefined;
}

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ category: string }>;
  searchParams: Promise<{ q?: string }>;
}): Promise<Metadata> {
  const { category: slug } = await params;
  const href = sectionHref(slug);
  if (!href) return { title: "Category not found", robots: { index: false, follow: false } };

  const section = siteSection(href)!;
  const session = await getSession();
  const { q } = await searchParams;
  const input = { title: section.title, description: section.description, path: href };
  if (session) return gatedMetadata(input);
  if ((q ?? "").trim()) return { ...pageMetadata(input), robots: { index: false, follow: true } };
  return pageMetadata(input);
}

export default async function StoreCategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ category: string }>;
  searchParams: Promise<{ q?: string }>;
}) {
  const { category: slug } = await params;
  const href = sectionHref(slug);
  const category = getStoreCategory(slug);
  if (!href || !category) notFound();

  const session = await getSession();
  if (!session) return <PublicCatalog href={href} />;

  const { q } = await searchParams;
  const { StoreCatalog } = await import("@/components/StoreCatalog");
  return <StoreCatalog category={category.id} query={(q ?? "").trim()} />;
}
