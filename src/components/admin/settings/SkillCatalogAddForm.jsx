import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FiPlus } from "react-icons/fi";
import { Button } from "../../ui";
import { inputClass } from "./runtime-settings-ui";
import { NAME_MAX, SKILL_GROUPS, SLUG_PATTERN, parseAliases } from "./skill-catalog-model";

/**
 * Form "Thêm kỹ năng" of the draft: slug (a permanent identifier), name, group and aliases (commas or new lines). The server has the last word
 * (a slug or alias already in use is refused and named); this only blocks an empty or malformed slug / name. Props: busy, onAdd(input) -> Promise<boolean>.
 */
const SkillCatalogAddForm = ({ busy, onAdd }) => {
  const { t } = useTranslation("adminOps");
  const [form, setForm] = useState({ slug: "", name: "", group: SKILL_GROUPS[0], aliases: "" });
  const set = (field) => (event) => setForm((previous) => ({ ...previous, [field]: event.target.value }));
  const slugBad = form.slug !== "" && !SLUG_PATTERN.test(form.slug);
  const valid = SLUG_PATTERN.test(form.slug) && form.name.trim() !== "" && form.name.trim().length <= NAME_MAX;

  const submit = async (event) => {
    event.preventDefault();
    const added = await onAdd({ slug: form.slug, name: form.name.trim(), group: form.group, aliases: parseAliases(form.aliases) });
    if (added) setForm({ slug: "", name: "", group: form.group, aliases: "" });
  };

  return (
    <form onSubmit={submit} className="rounded-card border border-line bg-tint/40 p-4 space-y-3" data-testid="skill-add-form">
      <h3 className="text-sm font-semibold text-ink">{t("settings.skillCatalog.add.title")}</h3>
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <label className="text-xs font-medium text-muted">
          {t("settings.skillCatalog.add.slug")}
          <input className={`${inputClass(slugBad)} mt-1`} value={form.slug} onChange={set("slug")} data-testid="skill-add-slug" aria-invalid={slugBad || undefined} />
        </label>
        <label className="text-xs font-medium text-muted">
          {t("settings.skillCatalog.add.name")}
          <input className={`${inputClass(false)} mt-1`} value={form.name} onChange={set("name")} maxLength={NAME_MAX * 2} data-testid="skill-add-name" />
        </label>
        <label className="text-xs font-medium text-muted">
          {t("settings.skillCatalog.add.group")}
          <select className={`${inputClass(false)} mt-1`} value={form.group} onChange={set("group")} data-testid="skill-add-group">
            {SKILL_GROUPS.map((group) => <option key={group} value={group}>{t(`settings.skillCatalog.groups.${group}`)}</option>)}
          </select>
        </label>
        <label className="text-xs font-medium text-muted">
          {t("settings.skillCatalog.add.aliases")}
          <input className={`${inputClass(false)} mt-1`} value={form.aliases} onChange={set("aliases")} data-testid="skill-add-aliases" />
        </label>
      </div>
      {slugBad && <p className="text-xs font-medium text-danger" role="alert">{t("settings.skillCatalog.errors.invalid_slug")}</p>}
      <Button type="submit" size="sm" disabled={!valid || Boolean(busy)} loading={busy === "addSkill"} leftIcon={<FiPlus className="w-4 h-4" />} data-testid="skill-add-submit">
        {t("settings.skillCatalog.add.submit")}
      </Button>
    </form>
  );
};

export default SkillCatalogAddForm;
