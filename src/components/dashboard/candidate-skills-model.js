/** Pure rules of the candidate skills list (no React, no API), unit tested with `node --test`. */
import { fold } from "../../pages/public/home/job-search-matching.js";

export const MAX_CANDIDATE_SKILLS = 20;
export const MAX_SKILL_LENGTH = 40;

/** Fields `PUT /api/users/profile` writes. It replaces the whole row: a field left out is erased on the server. */
const PROFILE_FIELDS = [
  "phone", "profilePicture", "experience", "education", "bio", "location", "website", "linkedin", "github", "employerDetails",
];

/** Full profile payload that changes only the skills and sends every other stored field back unchanged. */
export const profilePayloadWithSkills = (profile, skills) => ({
  ...Object.fromEntries(PROFILE_FIELDS.filter((field) => profile?.[field] != null).map((field) => [field, profile[field]])),
  skills,
});

/** Adds "a, b" typed at once; skips blanks and duplicates (case / accent insensitive); stops at the limit. */
export const addSkills = (skills, input) => {
  const next = [...skills];
  const known = new Set(skills.map(fold));
  for (const raw of String(input).split(",")) {
    const skill = raw.trim().replace(/\s+/g, " ").slice(0, MAX_SKILL_LENGTH);
    if (!skill || known.has(fold(skill)) || next.length >= MAX_CANDIDATE_SKILLS) continue;
    known.add(fold(skill));
    next.push(skill);
  }
  return next;
};
