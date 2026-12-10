// The text rules of ai-service's `Text` (hide_input_in_errors; no control characters, no line breaks, no surrogate halves),
// the same checks as resume-service's studio/text-safety.js plus the control range. Pure: returns the path of the first
// offending string of a canonical jd_structured (every text in it is a single line), or null.
// eslint-disable-next-line no-control-regex -- the control range is the point
const FORBIDDEN = /[\u0000-\u001f\u007f]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

function forbiddenText(jd) {
  const texts = [["title", jd.title]];
  for (const field of ["skills_required", "skills_nice_to_have"]) jd[field].forEach((skill, i) => texts.push([`${field}[${i}].name`, skill.name]));
  jd.responsibilities.forEach((line, i) => texts.push([`responsibilities[${i}]`, line]));
  const found = texts.find(([, value]) => typeof value === "string" && FORBIDDEN.test(value));
  return found ? found[0] : null;
}

module.exports = { forbiddenText };
