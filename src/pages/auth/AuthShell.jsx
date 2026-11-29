import { useTranslation } from "react-i18next";
import { FaCheckCircle } from "react-icons/fa";
import { Card } from "../../components/ui";

const HIGHLIGHTS = ["verified", "direct", "interview"];

/**
 * Centred two-column layout shared by Login and Register: a compact value panel (desktop only, about 40% of the
 * width) and the form card. `mode` selects the copy ("login" | "register").
 * The page keeps the public Navbar but no Footer (see chrome-visibility.js) and is at least one viewport
 * tall minus the Navbar, so the form is vertically centred and fits at 1366x768; it still grows for errors.
 */
const AuthShell = ({ mode, children }) => {
  const { t } = useTranslation("auth");
  return (
    <div className="bg-canvas">
      <div className="mx-auto grid min-h-[calc(100dvh-4.75rem)] max-w-5xl items-center gap-8 px-4 py-6 sm:py-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-10">
        <aside className="hidden rounded-card border border-tint-line bg-tint p-6 lg:block">
          <h1 className="text-3xl font-extrabold leading-tight text-ink">{t(`shell.${mode}.title`)}</h1>
          <p className="mt-3 text-base leading-6 text-muted">{t(`shell.${mode}.subtitle`)}</p>
          <ul className="mt-5 space-y-3">
            {HIGHLIGHTS.map((item) => (
              <li key={item} className="flex items-start gap-2.5 text-[15px] leading-snug text-ink">
                <FaCheckCircle className="mt-0.5 shrink-0 text-primary-500" aria-hidden="true" />
                <span>{t(`shell.highlights.${item}`)}</span>
              </li>
            ))}
          </ul>
        </aside>

        <Card padding="md" className="mx-auto w-full max-w-lg lg:max-w-none">
          <div className="mb-4 lg:hidden">
            <h1 className="text-2xl font-extrabold leading-tight text-ink">{t(`shell.${mode}.title`)}</h1>
            <p className="mt-1 text-sm text-muted">{t(`shell.${mode}.subtitle`)}</p>
          </div>
          {children}
        </Card>
      </div>
    </div>
  );
};

export default AuthShell;
