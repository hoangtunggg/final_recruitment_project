import { useTranslation } from "react-i18next";
import { useEnumLabel } from "../i18n/helpers";
import { readAuditDetails } from "../utils/audit-log-text";

/** Returns (log) => one readable sentence for its details, or "" when the log has none. */
export default function useAuditText() {
  const { t } = useTranslation("adminOps");
  const enumLabel = useEnumLabel();
  return (log) => {
    const read = readAuditDetails(log.details);
    if (!read) return log.details && log.details !== "{}" ? log.details : "";
    if (read.kind === "deleted") {
      return t("auditDetails.deleted", { name: read.name, email: read.email, role: enumLabel("userRole", read.role) });
    }
    const value = read.kind === "role" ? enumLabel("userRole", read.value) : t(`userStatus.${read.value}`, { defaultValue: read.value });
    return t(`auditDetails.${read.kind}`, { value });
  };
}
