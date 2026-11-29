/**
 * Pure helpers for the home page job browser: IT category definitions, filtering, sorting, counts.
 * JobPortal is an IT-only recruitment platform: categories are the 5 skill groups of the seeded JD data
 * (backend, frontend, mobile & fullstack, devops & cloud, AI & data). Filter values stay URL/API values;
 * only labels are translated (public:home.categories.<id>, public:home.filters.salaryOptions.<value>).
 */
import { FaServer, FaDesktop, FaMobileAlt, FaCloud, FaBrain } from "react-icons/fa";

/** `id` is also the i18n key, `slug` is what goes in the URL; a job belongs to every group whose keywords it mentions. */
export const CATEGORIES = [
  { id: "backend", slug: "backend", icon: FaServer, tone: "bg-primary-100 text-primary-700 dark:bg-primary-900/50 dark:text-primary-300",
    keywords: ["backend", "back-end", "java", "spring", "python", "django", "fastapi", "node", "nestjs", "golang", ".net", "c#", "php", "laravel", "ruby", "api", "microservice"] },
  { id: "frontend", slug: "frontend", icon: FaDesktop, tone: "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300",
    keywords: ["frontend", "front-end", "react", "vue", "angular", "next.js", "typescript", "javascript", "html", "css", "ui developer"] },
  { id: "mobile", slug: "mobile-fullstack", icon: FaMobileAlt, tone: "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300",
    keywords: ["mobile", "android", "ios", "flutter", "react native", "kotlin", "swift", "fullstack", "full-stack", "full stack"] },
  { id: "devops", slug: "devops-cloud", icon: FaCloud, tone: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300",
    keywords: ["devops", "cloud", "aws", "azure", "gcp", "kubernetes", "docker", "ci/cd", "sre", "system admin", "network", "linux", "security", "infrastructure"] },
  { id: "aiData", slug: "ai-data", icon: FaBrain, tone: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
    keywords: [" ai ", "machine learning", " ml ", "deep learning", "data engineer", "data scientist", "data analyst", "big data", "spark", "llm", "nlp", "computer vision", "power bi", "sql"] },
];

/** Quick tags under the hero search. `enumGroup` = label from common enums, otherwise public:home.categories.<id>. */
export const QUICK_TAGS = [
  { id: "fullTime", type: "type", value: "Full-time", enumGroup: "jobType" },
  { id: "backend", type: "category", value: "backend" },
  { id: "frontend", type: "category", value: "frontend" },
  { id: "aiData", type: "category", value: "ai-data" },
];

export const TYPE_OPTIONS = ["Full-time", "Part-time", "Contract", "Internship"];
export const EXPERIENCE_OPTIONS = ["Entry Level", "Mid Level", "Senior Level", "Lead", "Manager"];
/** Monthly salary in million VND. */
export const SALARY_OPTIONS = ["under-15", "15-25", "25-40", "40-60", "60+"];

const USD_TO_MILLION_VND = 0.025; // rough rate, only to place USD postings into a VND bucket

/** "15 - 25 triệu VND" -> [15, 25]; "Từ 15 triệu" -> [15, 15]; "1,000 - 2,000 USD" -> [25, 50]; unknown -> null. */
export const salaryRangeMillions = (salary) => {
  if (!salary) return null;
  const numbers = (salary.match(/\d[\d.,]*/g) || []).map((token) => parseFloat(token.replace(/,/g, "")));
  if (!numbers.length) return null;
  const scale = /usd|\$/i.test(salary) ? USD_TO_MILLION_VND : 1;
  const values = numbers.map((value) => value * scale);
  return [values[0], values[values.length - 1]];
};

const checkSalaryRange = (jobSalary, filterSalary) => {
  if (!filterSalary) return true;
  const range = salaryRangeMillions(jobSalary);
  if (!range) return false; // "negotiable" postings do not match a concrete salary filter
  const [low, high] = range;
  if (filterSalary === "under-15") return high < 15;
  if (filterSalary === "60+") return high >= 60;
  const [from, to] = filterSalary.split("-").map(Number);
  return high >= from && low <= to; // ranges overlap
};

const jobText = (job) =>
  ` ${job.title || ""} ${job.requirements || ""} ${job.skills || ""} ${job.description || ""} `.toLowerCase();

const inCategory = (job, category) => {
  const text = jobText(job);
  return category.keywords.some((keyword) => text.includes(keyword));
};

/** How many published jobs belong to each IT group. */
export const countByCategory = (jobs) =>
  Object.fromEntries(CATEGORIES.map((category) => [category.id, jobs.filter((job) => inCategory(job, category)).length]));

export const filterJobs = (jobs, { search, location, category, type, experience, salary }) => {
  const group = CATEGORIES.find((item) => item.slug === category);
  return jobs.filter((job) => {
    const query = search.toLowerCase();
    const matchesSearch = !search || jobText(job).includes(query) || (job.company || "").toLowerCase().includes(query);
    const matchesLocation = !location || (job.location || "").toLowerCase().includes(location.toLowerCase());
    const matchesCategory = !category || (group ? inCategory(job, group) : jobText(job).includes(category.toLowerCase()));
    const matchesType = !type || (job.type || "").toLowerCase() === type.toLowerCase();
    const matchesExperience = !experience || job.experience === experience;
    const matchesSalary = checkSalaryRange(job.salary, salary);
    return matchesSearch && matchesLocation && matchesCategory && matchesType && matchesExperience && matchesSalary;
  });
};

export const sortJobs = (jobs, sortBy) => {
  const list = [...jobs];
  if (sortBy === "salary-desc") {
    const top = (job) => salaryRangeMillions(job.salary)?.[1] ?? 0;
    return list.sort((a, b) => top(b) - top(a));
  }
  if (sortBy === "title-asc") return list.sort((a, b) => (a.title || "").localeCompare(b.title || ""));
  const time = (job) => new Date(job.createdAt || job.posted || 0).getTime();
  return list.sort((a, b) => time(b) - time(a));
};
