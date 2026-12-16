import Link from "next/link";
import { JsonLd } from "@/components/JsonLd";
import { siteSection, siteSections, type SiteSectionHref } from "@/data/site-sections";
import { PRODUCT_USE_STATEMENT, QUALIFIED_RESEARCHER_STATEMENT } from "@/lib/compliance";
import { getSiteUrl, siteName, supportEmail } from "@/lib/site";

export function PublicCatalog({ href }: { href: SiteSectionHref }) {
  const section = siteSection(href);
  if (!section) return null;

  const siteUrl = getSiteUrl();
  const pageUrl = `${siteUrl}${section.href}`;
  const related = siteSections.filter((item) => item.href !== section.href);
  const crumbs = [
    { name: "Home", item: siteUrl },
    { name: "Research Catalog", item: `${siteUrl}/store` },
    ...(section.href === "/store" ? [] : [{ name: section.title, item: pageUrl }]),
  ];

  return (
    <section className="bg-canvas py-12 lg:py-16">
      <JsonLd
        data={[
          {
            "@context": "https://schema.org",
            "@type": "WebPage",
            name: section.title,
            description: section.description,
            url: pageUrl,
            isPartOf: { "@type": "WebSite", name: siteName, url: siteUrl },
            about: {
              "@type": "Organization",
              name: siteName,
              url: siteUrl,
              email: supportEmail,
              areaServed: "United States",
            },
          },
          {
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: crumbs.map((crumb, index) => ({
              "@type": "ListItem",
              position: index + 1,
              name: crumb.name,
              item: crumb.item,
            })),
          },
        ]}
      />
      <div className="content-container">
        <p className="index-label">Catalog · Research use only</p>
        <h1 className="mt-3 max-w-3xl font-display text-4xl font-semibold tracking-tight text-ink lg:text-6xl">
          {section.title}
        </h1>
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-ink-soft">{section.description}</p>
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-ink-soft">{PRODUCT_USE_STATEMENT}</p>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted">{QUALIFIED_RESEARCHER_STATEMENT}</p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Link href="/signup" className="btn-primary">
            Create a researcher account
          </Link>
          <Link href="/login" className="btn-secondary">
            Sign in
          </Link>
        </div>

        <nav className="mt-14" aria-label="Related sections">
          <h2 className="font-display text-2xl font-semibold tracking-tight text-ink">Elsewhere on Ovora Labs</h2>
          <ul className="mt-6 grid gap-4 sm:grid-cols-2">
            {related.map((item) => (
              <li key={item.href} className="rounded-2xl border border-line p-5">
                <Link href={item.href} className="font-display text-xl font-semibold text-ink hover:text-accent">
                  {item.title}
                </Link>
                <p className="mt-2 text-sm leading-relaxed text-ink-soft">{item.description}</p>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </section>
  );
}
