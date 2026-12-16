import { PublicCatalog } from "@/components/PublicCatalog";
import { siteSection } from "@/data/site-sections";
import { getSession } from "@/lib/auth/session";
import { gatedMetadata, pageMetadata } from "@/lib/site";

export const dynamic = "force-dynamic";

const section = siteSection("/store")!;

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const session = await getSession();
  const { q } = await searchParams;
  const metadata = pageMetadata({
    title: section.title,
    description: section.description,
    path: "/store",
  });
  if (session) return gatedMetadata({ title: section.title, description: section.description, path: "/store" });
  if ((q ?? "").trim()) return { ...metadata, robots: { index: false, follow: true } };
  return metadata;
}

export default async function StorePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const session = await getSession();
  if (!session) return <PublicCatalog href="/store" />;

  const params = await searchParams;
  const { StoreCatalog } = await import("@/components/StoreCatalog");
  return <StoreCatalog category="all" query={(params.q ?? "").trim()} />;
}
