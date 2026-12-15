import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import settingService from "../services/settingService";
import { useEnumLabel } from "../i18n/helpers";
import { mergeStatusOptions, statusChoices } from "../components/admin/applications/merge-status-options.js";

/**
 * Application statuses with the labels, order and visibility the admin set (spec 021 US7, GET /api/settings/ui). Until the answer comes
 * (or when it fails) the built-in list from application-status-options.js is used, so a screen never waits for or breaks on the API.
 * Returns { all, choicesFor(current), labelOf(code) }:
 *   all           every status [{ code, label, visible }] in display order: for filters and lists (a hidden status can still have applications)
 *   choicesFor    the statuses to offer when changing the status of an application now at `current` (hidden ones left out, `current` kept)
 *   labelOf       label of one status; a code outside the 9 gets the generic i18n label
 */
export default function useApplicationStatusOptions() {
  const { i18n } = useTranslation();
  const enumLabel = useEnumLabel();
  const [config, setConfig] = useState(null);

  useEffect(() => {
    let active = true;
    settingService
      .getUiSettings()
      .then((data) => active && setConfig(data?.status_options ?? null))
      .catch(() => {}); // keep the built-in list
    return () => {
      active = false;
    };
  }, []);

  const language = (i18n.resolvedLanguage || i18n.language) === "en" ? "en" : "vi";
  return useMemo(() => {
    const all = mergeStatusOptions(config, language, (code) => enumLabel("applicationStatus", code));
    const labels = new Map(all.map((status) => [status.code, status.label]));
    return {
      all,
      choicesFor: (current) => statusChoices(all, current),
      labelOf: (code) => labels.get(code) ?? enumLabel("applicationStatus", code),
    };
  }, [config, language, enumLabel]);
}
