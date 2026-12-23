import { useTranslation } from "react-i18next";
import LinkedText from "../../components/common/LinkedText";
import { Card } from "../../components/ui";

/**
 * Public privacy policy (/privacy). Required by Google for the OAuth consent screen
 * (Branding → Privacy policy link). Text lives in public.json → privacy (vi + en).
 */
const PrivacyPolicyPage = () => {
  const { t } = useTranslation("public");
  const sections = t("privacy.sections", { returnObjects: true });

  return (
    <div className="bg-canvas px-4 py-10" data-testid="privacy-policy">
      <Card padding="lg" className="mx-auto max-w-3xl">
        <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">{t("privacy.title")}</h1>
        <p className="mt-2 text-sm text-muted">{t("privacy.updated")}</p>
        <p className="mt-4 leading-relaxed text-ink">{t("privacy.intro")}</p>
        {Array.isArray(sections) &&
          sections.map((section) => (
            <section key={section.heading} className="mt-6">
              <h2 className="text-lg font-bold text-ink">{section.heading}</h2>
              <ul className="mt-2 list-disc space-y-1 pl-5 leading-relaxed text-muted">
                {section.items.map((item) => (
                  <li key={item}>
                    <LinkedText text={item} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
      </Card>
    </div>
  );
};

export default PrivacyPolicyPage;
