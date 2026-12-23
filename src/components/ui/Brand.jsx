import { useTranslation } from "react-i18next";
import { cx } from "./ui-styles";

/**
 * Logo + "HireReady" wordmark (Figma: light "Hire" + bold teal "Ready").
 * Props: showTagline (small line under the name), size "md" | "lg", className.
 * Not a link itself: wrap it in <Link> where needed. Shrinks a little below `sm`.
 */
const Brand = ({ showTagline = false, size = "md", className = "" }) => {
  const { t } = useTranslation("common");
  const large = size === "lg";
  return (
    <span className={cx("inline-flex items-center gap-2.5", className)}>
      <img
        src="/logo.png"
        alt={t("app.logoAlt")}
        className={cx(
          // The logo is navy: a white tile keeps it visible in dark mode
          "shrink-0 object-contain dark:rounded-lg dark:bg-white dark:p-1",
          large ? "h-12 w-12" : "h-9 w-9 sm:h-10 sm:w-10"
        )}
      />
      <span className="flex flex-col leading-tight">
        <span
          className={cx(
            "font-normal tracking-tight text-ink",
            large ? "text-3xl" : "text-xl sm:text-2xl"
          )}
        >
          Hire<b className="font-bold text-primary-text">Ready</b>
        </span>
        {showTagline && (
          <span className="hidden text-[11px] font-semibold uppercase tracking-wider text-muted sm:block">
            {t("app.tagline")}
          </span>
        )}
      </span>
    </span>
  );
};

export default Brand;
