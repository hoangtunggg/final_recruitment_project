// Sentence naming the invalid field, built from the editor's own labels. `ref` comes from invalidFieldRef(path).
export function invalidFieldText(t, ref) {
  if (!ref) return t("errors.invalidDocument");
  const section = ref.section ? t(`editor.sections.${ref.section}`, { defaultValue: ref.section }) : null;
  const where = section ? (ref.item ? `${section} #${ref.item}` : section) : null;
  const field = t(`editor.fields.${ref.field}`, { defaultValue: t(`errors.fieldNames.${ref.field}`, { defaultValue: ref.field }) });
  return t("errors.invalidField", { where: where ? `${where} / ${field}` : field });
}
