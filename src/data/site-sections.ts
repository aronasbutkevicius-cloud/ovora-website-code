/**
 * Public pages Google can crawl. None of these descriptions name a compound
 * or state a price. Compound listings stay behind a researcher sign-in.
 */
export const siteSections = [
  {
    href: "/store",
    title: "Research Catalog",
    description:
      "Overview of the Ovora Labs research catalog. Single-vial materials for qualified laboratories. Compound listings and checkout open after sign-in. Research use only. Not for human consumption.",
  },
  {
    href: "/store/lyophilized-peptides",
    title: "Lyophilized Peptides",
    description:
      "Single-vial lyophilized research peptides from Ovora Labs. Purity is checked by HPLC before release, and a certificate of analysis is available on request. Research use only. Not for human consumption.",
  },
  {
    href: "/store/laboratory-supplies",
    title: "Laboratory Supplies",
    description:
      "Laboratory supplies sold with the Ovora Labs research catalog, one unit at a time. The item list is shown after a researcher signs in. Research use only. Not for human consumption.",
  },
  {
    href: "/about",
    title: "About",
    description:
      "Ovora Labs is a United States company supplying research-grade peptides. Support and shipping are handled in the United States. Research use only.",
  },
  {
    href: "/coa",
    title: "Certificates of Analysis",
    description:
      "How to request a certificate of analysis for an Ovora Labs research batch, and what the document covers. Research use only.",
  },
  {
    href: "/quality",
    title: "Quality Assurance",
    description:
      "How Ovora Labs checks a batch before release, including HPLC purity review and independent identity testing. Research use only.",
  },
  {
    href: "/faq",
    title: "FAQ",
    description:
      "Answers about Ovora Labs research peptides: catalog access, the research-use-only policy, purity, certificates of analysis, and shipping.",
  },
  {
    href: "/contact",
    title: "Contact",
    description:
      "Contact Ovora Labs in the United States at support@ovoralabs.com for questions about research materials, certificates of analysis, and shipping.",
  },
  {
    href: "/research-use",
    title: "Research Use Only",
    description:
      "Ovora Labs materials are sold for laboratory research use only. They are not for human or veterinary consumption, and they are not a drug, food, or cosmetic.",
  },
] as const;

export type SiteSectionHref = (typeof siteSections)[number]["href"];

export function siteSection(href: string) {
  return siteSections.find((section) => section.href === href);
}

export const catalogSectionHrefs = ["/store", "/store/lyophilized-peptides", "/store/laboratory-supplies"] as const;
