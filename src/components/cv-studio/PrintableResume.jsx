import { useTranslation } from "react-i18next";
import { safeHttpUrl } from "../../utils/resume-studio/review-model";
import { pickValue } from "../../utils/resume-studio/live-preview-model";
import "./cv-studio-print.css";

const range = (start, end) => [start, end].filter(Boolean).join(" – ");

/** http(s) links become anchors; every other value is plain text (no mailto:, tel:, javascript: ...). */
const Link = ({ url }) => {
  const href = safeHttpUrl(url);
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {url}
    </a>
  ) : (
    <span>{url}</span>
  );
};

const Bullets = ({ entries }) =>
  entries.length > 0 && (
    <ul>
      {entries.map((e) => (
        <li key={e.id}>{e.text}</li>
      ))}
    </ul>
  );

// `pick` (data-cv-pick) lets the live preview map a click back to the editor; it changes nothing on paper.
const Entry = ({ title, sub, dates, bullets, tech, pick }) => (
  <div data-cv-pick={pick}>
    <h3>{[title, sub].filter(Boolean).join(" — ")}</h3>
    {dates && <p className="cv-print-meta">{dates}</p>}
    <Bullets entries={bullets ?? []} />
    {tech?.length > 0 && <p className="cv-print-meta">{tech.join(", ")}</p>}
  </div>
);

const Section = ({ title, show, children, pick }) =>
  show ? (
    <section data-cv-pick={pick}>
      <h2>{title}</h2>
      {children}
    </section>
  ) : null;

/** The single print template. Rendered with React text only (no HTML injection); headings in the CV's own language. */
const PrintableResume = ({ resume }) => {
  const { i18n } = useTranslation("cvStudio");
  const t = i18n.getFixedT(resume.language, "cvStudio");
  const { basics } = resume;
  const contact = [basics.email, basics.phone, basics.location].filter(Boolean);
  const heading = (s) => t(`editor.sections.${s}`);

  return (
    <article className="cv-print-root" data-testid="printable-resume">
      <header data-cv-pick={pickValue("basics")}>
        <h1>{basics.full_name}</h1>
        {basics.headline && <p>{basics.headline}</p>}
        {contact.length > 0 && <p className="cv-print-meta">{contact.join(" · ")}</p>}
        {basics.links.length > 0 && (
          <p className="cv-print-meta">
            {basics.links.map((l, i) => (
              <span key={l.id}>
                {i > 0 && " · "}
                <Link url={l.url} />
              </span>
            ))}
          </p>
        )}
      </header>
      <Section title={t("print.summary")} show={Boolean(basics.summary)} pick={pickValue("basics")}>
        <p>{basics.summary}</p>
      </Section>
      <Section title={heading("experience")} show={resume.experience.length > 0} pick={pickValue("experience")}>
        {resume.experience.map((x) => (
          <Entry key={x.id} pick={pickValue("experience", x.id)} title={x.title} sub={x.company} dates={range(x.start_date, x.end_date)} bullets={x.bullets} tech={x.tech_stack} />
        ))}
      </Section>
      <Section title={heading("projects")} show={resume.projects.length > 0} pick={pickValue("projects")}>
        {resume.projects.map((x) => (
          <div key={x.id} data-cv-pick={pickValue("projects", x.id)}>
            <Entry title={x.name} sub={x.role} dates={range(x.start_date, x.end_date)} bullets={x.bullets} tech={x.tech_stack} />
            {x.url && <p className="cv-print-meta"><Link url={x.url} /></p>}
          </div>
        ))}
      </Section>
      <Section title={heading("education")} show={resume.education.length > 0} pick={pickValue("education")}>
        {resume.education.map((x) => (
          <Entry key={x.id} pick={pickValue("education", x.id)} title={x.school} sub={[x.degree, x.major].filter(Boolean).join(", ")} dates={[range(x.start_date, x.end_date), x.gpa && `GPA ${x.gpa}`].filter(Boolean).join(" · ")} />
        ))}
      </Section>
      <Section title={heading("skills")} show={resume.skills.length > 0} pick={pickValue("skills")}>
        {resume.skills.map((x) => (
          <p key={x.id} data-cv-pick={pickValue("skills", x.id)}>
            {x.group && <strong>{x.group}: </strong>}
            {x.items.join(", ")}
          </p>
        ))}
      </Section>
      <Section title={heading("certifications")} show={resume.certifications.length > 0} pick={pickValue("certifications")}>
        {resume.certifications.map((x) => (
          <p key={x.id} data-cv-pick={pickValue("certifications", x.id)}>{[x.name, x.issuer, x.date].filter(Boolean).join(" — ")}</p>
        ))}
      </Section>
      <Section title={heading("languages")} show={resume.languages.length > 0} pick={pickValue("languages")}>
        {resume.languages.map((x) => (
          <p key={x.id} data-cv-pick={pickValue("languages", x.id)}>{[x.name, x.level].filter(Boolean).join(" — ")}</p>
        ))}
      </Section>
      <Section title={heading("awards")} show={resume.awards.length > 0} pick={pickValue("awards")}>
        {resume.awards.map((x) => (
          <p key={x.id} data-cv-pick={pickValue("awards", x.id)}>{[x.name, x.issuer, x.date].filter(Boolean).join(" — ")}</p>
        ))}
      </Section>
      {resume.custom_sections.map((s) => (
        <Section key={s.id} title={s.title ?? heading("custom_sections")} show={s.items.length > 0} pick={pickValue("custom_sections", s.id)}>
          <Bullets entries={s.items} />
        </Section>
      ))}
    </article>
  );
};

export default PrintableResume;
