import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FiCheckCircle, FiCopy, FiTrash2 } from "react-icons/fi";
import { Badge, Button } from "../../ui";
import AdminNoticeBanner from "../shared/AdminNoticeBanner";
import { AdminErrorState, AdminLoadingState } from "../shared/AdminListStates";
import SkillCatalogAddForm from "./SkillCatalogAddForm";
import SkillCatalogRow from "./SkillCatalogRow";
import { countDiff, diffCatalogs, matchesQuery, shortId } from "./skill-catalog-model";
import { inputClass } from "./runtime-settings-ui";
import useSkillCatalog from "./useSkillCatalog";

/**
 * Tab "Danh mục kỹ năng" (spec 021 US6, FR-018 / FR-019): the skills and aliases services use to read a job description. The published version
 * is read-only; an admin edits a DRAFT (add, rename, aliases, merge, retire; nothing is deleted) and publishes it as a new version. The draft
 * shows what differs from the published version. Services switch to a published version within ~30 s; results made with an older one keep their label.
 */
const SkillCatalogTab = () => {
  const { t } = useTranslation("adminOps");
  const catalog = useSkillCatalog();
  const { status, published, draft, notice, busy, run } = catalog;
  const [view, setView] = useState("published"); // which version the list shows; "draft" only while a draft exists
  const [query, setQuery] = useState("");
  const [showInactive, setShowInactive] = useState(false);

  if (status === "loading") return <AdminLoadingState text={t("settings.runtime.loading")} />;
  if (status === "error") return <AdminErrorState title={t("settings.skillCatalog.errors.load")} message={notice?.message || ""} onRetry={catalog.reload} />;

  const showing = view === "draft" && draft ? draft : published;
  const editing = showing !== null && showing === draft;
  const marks = diffCatalogs(published, draft);
  const counts = countDiff(marks);
  const skills = (showing?.skills ?? []).filter((skill) => (showInactive || skill.active) && matchesQuery(skill, query));
  const targetsOf = (slug) => (showing.skills).filter((skill) => skill.active && skill.slug !== slug);
  const act = (action, ...args) => () => run(action, ...args);
  const publish = () => { if (window.confirm(t("settings.skillCatalog.confirm.publish", counts))) run("publish"); };
  const discard = () => { if (window.confirm(t("settings.skillCatalog.confirm.discard"))) { setView("published"); run("discardDraft"); } };
  const startDraft = async () => { if (await run("createDraft")) setView("draft"); };

  return (
    <div className="space-y-4" data-testid="skill-catalog-tab">
      <AdminNoticeBanner notification={notice} onDismiss={catalog.dismissNotice} />
      <p className="text-sm text-muted">{t("settings.skillCatalog.intro")}</p>

      <div className="flex flex-wrap items-center gap-2 text-sm text-ink" data-testid="skill-catalog-status">
        {published ? (
          <>
            <Badge tone="success" size="sm">{t("settings.skillCatalog.published")}</Badge>
            <code title={published.id}>{shortId(published.id)}</code>
            <span className="text-muted">{t("settings.skillCatalog.skillCount", { count: published.skills.filter((skill) => skill.active).length })}</span>
          </>
        ) : <span className="text-muted">{t("settings.skillCatalog.noPublished")}</span>}
        {draft && <Badge tone="info" size="sm">{t("settings.skillCatalog.draftBadge", counts)}</Badge>}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {draft && (
          <div role="group" aria-label={t("settings.skillCatalog.viewLabel")} className="flex gap-1">
            {["published", "draft"].map((name) => (
              <Button key={name} size="sm" variant={view === name ? "primary" : "outline"} aria-pressed={view === name} onClick={() => setView(name)} data-testid={`skill-view-${name}`}>
                {t(`settings.skillCatalog.view.${name}`)}
              </Button>
            ))}
          </div>
        )}
        {!draft && published && (
          <Button size="sm" loading={busy === "createDraft"} disabled={Boolean(busy)} leftIcon={<FiCopy className="w-4 h-4" />} onClick={startDraft} data-testid="skill-draft-create">{t("settings.skillCatalog.actions.createDraft")}</Button>
        )}
        {draft && (
          <>
            <Button size="sm" loading={busy === "publish"} disabled={Boolean(busy) || marks.size === 0} leftIcon={<FiCheckCircle className="w-4 h-4" />} onClick={publish} data-testid="skill-publish">{t("settings.skillCatalog.actions.publish")}</Button>
            <Button size="sm" variant="outline" disabled={Boolean(busy)} leftIcon={<FiTrash2 className="w-4 h-4" />} onClick={discard} data-testid="skill-draft-discard">{t("settings.skillCatalog.actions.discard")}</Button>
          </>
        )}
      </div>

      {editing && <SkillCatalogAddForm busy={busy} onAdd={(input) => run("addSkill", input)} />}

      <div className="flex flex-wrap items-center gap-4">
        <input type="search" className={`${inputClass(false)} max-w-sm`} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("settings.skillCatalog.search")} aria-label={t("settings.skillCatalog.search")} data-testid="skill-search" />
        <label className="flex items-center gap-2 text-sm text-ink">
          <input type="checkbox" className="h-4 w-4 accent-primary-600" checked={showInactive} onChange={(event) => setShowInactive(event.target.checked)} data-testid="skill-show-inactive" />
          {t("settings.skillCatalog.showInactive")}
        </label>
        <span className="text-xs text-muted" data-testid="skill-shown-count">{t("settings.skillCatalog.shown", { count: skills.length })}</span>
      </div>

      {skills.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">{t("settings.skillCatalog.empty")}</p>
      ) : (
        <ul className="divide-y divide-line" data-testid="skill-list">
          {skills.map((skill) => (
            <SkillCatalogRow
              key={skill.slug}
              skill={skill}
              mark={editing ? marks.get(skill.slug) : undefined}
              editable={editing}
              busy={busy}
              targets={editing ? targetsOf(skill.slug) : []}
              onEdit={(patch) => run("editSkill", skill.slug, patch)}
              onMerge={(into) => run("mergeSkill", skill.slug, into)}
              onRetire={act("retireSkill", skill.slug)}
            />
          ))}
        </ul>
      )}
    </div>
  );
};

export default SkillCatalogTab;
