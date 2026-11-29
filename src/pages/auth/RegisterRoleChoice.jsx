import { useTranslation } from "react-i18next";
import { FiBriefcase, FiUser } from "react-icons/fi";
import { cx } from "../../components/ui";

const ROLES = [
  { value: "jobseeker", icon: FiUser },
  { value: "employer", icon: FiBriefcase },
];

/** Radio-card choice between the two self-service account types (values sent to the API unchanged). */
const RegisterRoleChoice = ({ value, onChange }) => {
  const { t } = useTranslation("auth");
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium text-ink">{t("fields.accountType")}</legend>
      <div className="grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2">
        {ROLES.map((item) => {
          const role = item.value;
          const Icon = item.icon;
          const selected = value === role;
          return (
            <label
              key={role}
              className={cx(
                "flex min-h-14 cursor-pointer items-center gap-2.5 rounded-card border px-3 py-2 transition-colors focus-within:shadow-focus",
                selected ? "border-primary-500 bg-tint" : "border-line bg-surface hover:border-primary-300"
              )}
            >
              <input
                type="radio"
                name="role"
                value={role}
                checked={selected}
                onChange={onChange}
                className="sr-only"
                data-testid={`role-${role}`}
              />
              <span
                aria-hidden="true"
                className={cx(
                  "flex h-9 w-9 shrink-0 items-center justify-center rounded-full",
                  selected ? "bg-primary-600 text-white" : "bg-tint text-primary-text"
                )}
              >
                <Icon />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-ink">{t(`roles.${role}.title`)}</span>
                <span className="block truncate text-xs text-muted">{t(`roles.${role}.hint`)}</span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
};

export default RegisterRoleChoice;
