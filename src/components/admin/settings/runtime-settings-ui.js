import { useTranslation } from "react-i18next";

// Same look as the inputs of the other tabs of SystemSettings; a field with a problem gets a red border.
export const inputClass = (hasError) =>
  `w-full px-3.5 py-2 border rounded-lg bg-surface text-ink text-sm focus:ring-2 focus:outline-none disabled:opacity-60 disabled:cursor-not-allowed ${
    hasError ? "border-danger focus:ring-danger/40" : "border-line focus:ring-primary-500"
  }`;

/** A value as plain text: Bật / Tắt for a flag, the number for a limit, compact JSON for the scoring weights. */
export const useValueText = () => {
  const { t } = useTranslation("adminOps");
  return (value) => {
    if (typeof value === "boolean") return t(value ? "settings.runtime.on" : "settings.runtime.off");
    if (value === "") return t("settings.runtime.consent.unset"); // an enum with no value yet (consent notice version)
    return value !== null && typeof value === "object" ? JSON.stringify(value) : String(value);
  };
};
