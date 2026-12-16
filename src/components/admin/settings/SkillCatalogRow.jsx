import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Button } from "../../ui";
import { inputClass } from "./runtime-settings-ui";
import { NAME_MAX, SKILL_GROUPS, parseAliases } from "./skill-catalog-model";

const MARK_TONES = { added: "success", changed: "info", retired: "warning", merged: "warning" };

const EditPanel = ({ skill, busy, onSave, onCancel }) => {
  const { t } = useTranslation("adminOps");
  const [form, setForm] = useState({ name: skill.name, group: skill.group, aliases: skill.aliases.join(", ") });
  const set = (field) => (event) => setForm((previous) => ({ ...previous, [field]: event.target.value }));
  const valid = form.name.trim() !== "" && form.name.trim().length <= NAME_MAX;
  const save = async () => { if (await onSave({ name: form.name.trim(), group: form.group, aliases: parseAliases(form.aliases) })) onCancel(); };
  return (
    <div className="mt-2 grid grid-cols-1 md:grid-cols-[1fr_12rem_2fr_auto] gap-2 items-end" data-testid={`skill-edit-${skill.slug}`}>
      <label className="text-xs font-medium text-muted">{t("settings.skillCatalog.add.name")}
        <input className={`${inputClass(false)} mt-1`} value={form.name} onChange={set("name")} data-testid={`skill-edit-name-${skill.slug}`} />
      </label>
      <label className="text-xs font-medium text-muted">{t("settings.skillCatalog.add.group")}
        <select className={`${inputClass(false)} mt-1`} value={form.group} onChange={set("group")}>
          {SKILL_GROUPS.map((group) => <option key={group} value={group}>{t(`settings.skillCatalog.groups.${group}`)}</option>)}
        </select>
      </label>
      <label className="text-xs font-medium text-muted">{t("settings.skillCatalog.add.aliases")}
        <input className={`${inputClass(false)} mt-1`} value={form.aliases} onChange={set("aliases")} data-testid={`skill-edit-aliases-${skill.slug}`} />
      </label>
      <div className="flex gap-2">
        <Button size="sm" disabled={!valid || Boolean(busy)} loading={busy === "editSkill"} onClick={save} data-testid={`skill-edit-save-${skill.slug}`}>{t("settings.skillCatalog.actions.save")}</Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>{t("settings.skillCatalog.actions.cancel")}</Button>
      </div>
    </div>
  );
};

const MergePanel = ({ skill, targets, busy, onMerge, onCancel }) => {
  const { t } = useTranslation("adminOps");
  const [into, setInto] = useState("");
  const go = async () => {
    const target = targets.find((candidate) => candidate.slug === into);
    if (!window.confirm(t("settings.skillCatalog.confirm.merge", { slug: skill.slug, into: target.name }))) return;
    if (await onMerge(into)) onCancel();
  };
  return (
    <div className="mt-2 flex flex-wrap items-end gap-2" data-testid={`skill-merge-${skill.slug}`}>
      <label className="text-xs font-medium text-muted">{t("settings.skillCatalog.merge.into")}
        <select className={`${inputClass(false)} mt-1 min-w-56`} value={into} onChange={(event) => setInto(event.target.value)} data-testid={`skill-merge-into-${skill.slug}`}>
          <option value="">{t("settings.skillCatalog.merge.choose")}</option>
          {targets.map((target) => <option key={target.slug} value={target.slug}>{target.name} ({target.slug})</option>)}
        </select>
      </label>
      <Button size="sm" disabled={into === "" || Boolean(busy)} loading={busy === "mergeSkill"} onClick={go} data-testid={`skill-merge-go-${skill.slug}`}>{t("settings.skillCatalog.actions.merge")}</Button>
      <Button size="sm" variant="ghost" onClick={onCancel}>{t("settings.skillCatalog.actions.cancel")}</Button>
    </div>
  );
};

/**
 * One skill of the catalog: slug, name, group, aliases, its state, and (in the draft, for an active skill) edit / merge / retire.
 * Props: skill, mark (how it differs from the published version, or undefined), editable, busy, targets (active skills a merge may go into),
 * onEdit(patch) / onMerge(into) -> Promise<boolean>, onRetire().
 */
const SkillCatalogRow = ({ skill, mark, editable, busy, targets, onEdit, onMerge, onRetire }) => {
  const { t } = useTranslation("adminOps");
  const [mode, setMode] = useState(null); // "edit" | "merge" | null
  const open = (next) => () => setMode(mode === next ? null : next);
  const retire = () => { if (window.confirm(t("settings.skillCatalog.confirm.retire", { name: skill.name }))) onRetire(); };
  return (
    <li className={`py-3 ${skill.active ? "" : "opacity-70"}`} data-testid={`skill-row-${skill.slug}`} data-active={skill.active ? "true" : "false"}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-ink">{skill.name}</span>
        <code className="text-xs text-muted">{skill.slug}</code>
        <Badge size="sm">{t(`settings.skillCatalog.groups.${skill.group}`)}</Badge>
        {mark && <Badge size="sm" tone={MARK_TONES[mark]} data-testid={`skill-mark-${skill.slug}`}>{t(`settings.skillCatalog.marks.${mark}`)}</Badge>}
        {!skill.active && <Badge size="sm" tone="warning">{skill.merged_into ? t("settings.skillCatalog.mergedInto", { into: skill.merged_into }) : t("settings.skillCatalog.retired")}</Badge>}
        {editable && skill.active && (
          <span className="ml-auto flex gap-1">
            <Button size="sm" variant="ghost" onClick={open("edit")} data-testid={`skill-edit-open-${skill.slug}`}>{t("settings.skillCatalog.actions.edit")}</Button>
            <Button size="sm" variant="ghost" onClick={open("merge")} data-testid={`skill-merge-open-${skill.slug}`}>{t("settings.skillCatalog.actions.merge")}</Button>
            <Button size="sm" variant="ghost" disabled={Boolean(busy)} onClick={retire} data-testid={`skill-retire-${skill.slug}`}>{t("settings.skillCatalog.actions.retire")}</Button>
          </span>
        )}
      </div>
      {skill.aliases.length > 0 && <p className="mt-1 text-xs text-muted" data-testid={`skill-aliases-${skill.slug}`}>{skill.aliases.join(" · ")}</p>}
      {mode === "edit" && <EditPanel skill={skill} busy={busy} onSave={onEdit} onCancel={() => setMode(null)} />}
      {mode === "merge" && <MergePanel skill={skill} targets={targets} busy={busy} onMerge={onMerge} onCancel={() => setMode(null)} />}
    </li>
  );
};

export default SkillCatalogRow;
