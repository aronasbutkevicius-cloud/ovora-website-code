import type { Metadata } from "next";
import { ContactForm } from "@/components/ContactForm";
import { JsonLd } from "@/components/JsonLd";
import { PageHero } from "@/components/PageBits";
import { getSiteUrl, pageMetadata, siteName, supportEmail } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
  title: "Contact Us",
  description:
    "Contact Ovora Labs in the United States at support@ovoralabs.com for questions about research materials, certificates of analysis, and shipping.",
  path: "/contact",
});

export default function ContactPage() {
  const siteUrl = getSiteUrl();

  return (
    <section className="py-12 lg:py-16 bg-canvas min-h-[50vh]">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "ContactPage",
          name: "Contact Ovora Labs",
          url: `${siteUrl}/contact`,
          description:
            "Contact Ovora Labs in the United States at support@ovoralabs.com. Research use only.",
          mainEntity: {
            "@type": "Organization",
            name: siteName,
            url: siteUrl,
            email: supportEmail,
            areaServed: "United States",
          },
        }}
      />
      <div className="content-container">
        <PageHero
          title="Contact Us"
          subtitle="Questions about products, COAs, shipping, or research documentation? Our US-based team is here to help."
        />
        <div className="grid lg:grid-cols-2 gap-10 max-w-5xl">
          <div className="space-y-6">
            <div className="bg-surface-2 rounded-2xl p-6 border border-line">
              <p className="text-sm text-ink/45 mb-1">Email</p>
              <a
                href={`mailto:${supportEmail}`}
                className="text-lg font-medium text-ink hover:underline"
              >
                {supportEmail}
              </a>
            </div>
            <div className="bg-surface-2 rounded-2xl p-6 border border-line">
              <p className="text-sm text-ink/45 mb-1">Location</p>
              <p className="text-lg font-medium text-ink">United States</p>
            </div>
            <div className="bg-surface-2 rounded-2xl p-6 border border-line">
              <p className="text-sm text-ink/45 mb-1">Hours</p>
              <p className="text-lg font-medium text-ink">Mon–Fri, 9am–6pm ET</p>
            </div>
          </div>
          <ContactForm />
        </div>
      </div>
    </section>
  );
}
