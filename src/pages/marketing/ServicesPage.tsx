import { useTranslation } from "react-i18next";
import { MarketingCardGrid, MarketingHero } from "@/pages/_account/MarketingShell";

/**
 * Our services — what the app's «خدماتنا» lists (owner, 16 Dec 2026: the
 * website should have it too): events, talents and experiences, each linking
 * to its section.
 */
export function ServicesPage() {
  const { t } = useTranslation("marketing");
  const items = [
    { key: "events", href: "/events" },
    { key: "talents", href: "/talents" },
    { key: "experiences", href: "/experiences" },
  ] as const;

  return (
    <>
      <MarketingHero narrow eyebrow={t("services.eyebrow")} title={t("services.title")} subtitle={t("services.lede")} />
      <MarketingCardGrid
        items={items.map((item) => ({
          title: t(`services.${item.key}.title`),
          body: <p>{t(`services.${item.key}.body`)}</p>,
          links: [{ label: t(`services.${item.key}.cta`), href: item.href }],
        }))}
      />
    </>
  );
}
