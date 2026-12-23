/**
 * HireReady icon set for the employer and admin workspaces, drawn after the logo: a main line in the text colour, a soft
 * fill of the same colour, and one accent in the logo's cyan. 24px grid, 1.75px round strokes.
 *
 *   <JobsIcon className="h-5 w-5 text-primary-text" />
 *
 * The accent follows the CSS variable --icon-accent; set it to `currentColor` for a single-colour icon.
 */
const accent = { stroke: "var(--icon-accent, #06b6d4)" };
const accentFill = { fill: "var(--icon-accent, #06b6d4)", stroke: "none" };
const soft = { fill: "currentColor", fillOpacity: 0.12 };

const Svg = ({ children, className = "h-5 w-5", ...props }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"
    aria-hidden="true" focusable="false" className={className} {...props}>
    {children}
  </svg>
);

export const HomeIcon = (p) => (
  <Svg {...p}><path {...soft} d="M4 10.6 12 4l8 6.6V18a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 18z" /><path style={accent} d="M9.5 20.5V15a2.5 2.5 0 0 1 5 0v5.5" /></Svg>
);
export const JobsIcon = (p) => (
  <Svg {...p}><rect {...soft} x="3" y="7.5" width="18" height="13" rx="2.75" /><path d="M8.5 7.5V6A2.5 2.5 0 0 1 11 3.5h2A2.5 2.5 0 0 1 15.5 6v1.5" /><path style={accent} d="m8.75 14 2.4 2.4 4.35-4.6" /></Svg>
);
export const PostJobIcon = (p) => (
  <Svg {...p}><path {...soft} d="M19 10.5V8l-4.5-4.5h-7A2.5 2.5 0 0 0 5 6v12a2.5 2.5 0 0 0 2.5 2.5H11" /><path d="M14 3.75V6.5A2 2 0 0 0 16 8.5h2.75M8.5 12h3" /><path style={accent} d="M17.5 14v6.5M14.25 17.25h6.5" /></Svg>
);
export const PeopleIcon = (p) => (
  <Svg {...p}><circle {...soft} cx="9" cy="8" r="3.75" /><path {...soft} d="M2.5 20a6.5 6.5 0 0 1 13 0z" /><path style={accent} d="M15.75 4.6a3.6 3.6 0 0 1 0 6.8M18.25 14.4A6.2 6.2 0 0 1 21.5 20" /></Svg>
);
export const PersonIcon = (p) => (
  <Svg {...p}><circle style={accent} cx="12" cy="8" r="4" /><path {...soft} d="M4.5 20.5a7.5 7.5 0 0 1 15 0z" /></Svg>
);
export const PersonCheckIcon = (p) => (
  <Svg {...p}><circle {...soft} cx="9.5" cy="8" r="3.75" /><path {...soft} d="M3 20a6.5 6.5 0 0 1 13 0z" /><path style={accent} d="m16.5 9.75 1.75 1.75 3.25-3.5" /></Svg>
);
export const DocumentIcon = (p) => (
  <Svg {...p}><path {...soft} d="M5 6a2.5 2.5 0 0 1 2.5-2.5h7L19 8v10a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 5 18z" /><path d="M14 3.75V6.5A2 2 0 0 0 16 8.5h2.75" /><path style={accent} d="M8.75 12.5h6.5M8.75 16h4" /></Svg>
);
export const CalendarIcon = (p) => (
  <Svg {...p}><rect {...soft} x="3.5" y="5" width="17" height="15.5" rx="2.75" /><path d="M8 3v3.5M16 3v3.5M3.5 9.75h17" /><path style={accent} d="m9 14.75 2.1 2.1 3.9-4" /></Svg>
);
export const ChartIcon = (p) => (
  <Svg {...p}><path {...soft} d="M4 15.5h3v5H4zM10.5 13h3v7.5h-3zM17 11h3v9.5h-3z" /><path style={accent} d="m4 10.5 4.75-4 3.5 2.5L19 3.75M15.25 3.5H19.5v4.1" /></Svg>
);
export const SettingsIcon = (p) => (
  <Svg {...p}><path {...soft} d="M10.6 3.4a2.8 2.8 0 0 1 2.8 0l5 2.9a2.8 2.8 0 0 1 1.4 2.4v6.6a2.8 2.8 0 0 1-1.4 2.4l-5 2.9a2.8 2.8 0 0 1-2.8 0l-5-2.9a2.8 2.8 0 0 1-1.4-2.4V8.7a2.8 2.8 0 0 1 1.4-2.4z" /><circle style={accent} cx="12" cy="12" r="3.1" /></Svg>
);
export const BellIcon = (p) => (
  <Svg {...p}><path {...soft} d="M6 10a6 6 0 0 1 12 0c0 4.5 1.75 5.75 2 6.75H4C4.25 15.75 6 14.5 6 10z" /><path style={accent} d="M9.75 20a2.5 2.5 0 0 0 4.5 0" /></Svg>
);
export const ShieldIcon = (p) => (
  <Svg {...p}><path {...soft} d="M12 3.25 19.5 6v5.500c0 4.5-3.1 7.75-7.5 9.25-4.4-1.5-7.5-4.75-7.5-9.250V6z" /><path style={accent} d="m8.75 12 2.3 2.3 4.2-4.4" /></Svg>
);
export const KeyIcon = (p) => (
  <Svg {...p}><circle {...soft} cx="8" cy="15.5" r="4.75" /><path d="M11.5 12 20 3.5" /><path style={accent} d="m16 7.5 3 3M18.5 5l2 2" /></Svg>
);
export const BuildingIcon = (p) => (
  <Svg {...p}><path {...soft} d="M4.5 20.500V6A2.5 2.5 0 0 1 7 3.500h5A2.5 2.5 0 0 1 14.5 6v14.500z" /><path d="M14.5 10H17a2.5 2.5 0 0 1 2.5 2.500v8M2.5 20.500h19" /><path style={accent} d="M8 8h3M8 12h3M8 16h3" /></Svg>
);
export const MailIcon = (p) => (
  <Svg {...p}><rect {...soft} x="3" y="5" width="18" height="14.5" rx="2.75" /><path style={accent} d="m6.5 9 5.5 4.250L17.5 9" /></Svg>
);
export const LockIcon = (p) => (
  <Svg {...p}><rect {...soft} x="4.5" y="10" width="15" height="10.5" rx="2.75" /><path d="M8 10V7.500a4 4 0 0 1 8 0V10" /><path style={accent} d="M12 14v2.5" /></Svg>
);
export const PlanIcon = (p) => (
  <Svg {...p}><rect {...soft} x="3" y="5" width="18" height="14" rx="2.75" /><path d="M3 9.750h18" /><path style={accent} d="M7 14.750h4" /></Svg>
);
export const StarIcon = (p) => (
  <Svg {...p}><path {...soft} d="m12 3.5 2.6 5.3 5.9.85-4.25 4.15 1 5.850L12 16.900l-5.25 2.75 1-5.850L3.5 9.650l5.9-.850z" /><circle style={accentFill} cx="12" cy="12" r="1.6" /></Svg>
);
export const SlidersIcon = (p) => (
  <Svg {...p}><path d="M4 7h6.500M16 7h4M4 17h3.500M13 17h7" /><circle style={accent} cx="13.25" cy="7" r="2.5" /><circle {...soft} cx="10.25" cy="17" r="2.5" /></Svg>
);
export const ConsentIcon = (p) => (
  <Svg {...p}><rect {...soft} x="4" y="4" width="16" height="16" rx="3.25" /><path style={accent} d="m8.25 12.25 2.6 2.6 5-5.4" /></Svg>
);
export const StepsIcon = (p) => (
  <Svg {...p}><path d="M10.5 6.500H20M10.5 12H20M10.5 17.500H20" /><path style={accent} d="m3.5 6.5 1.25 1.250L7 5.25" /><circle style={accentFill} cx="5.25" cy="12" r="1.5" /><circle style={accentFill} cx="5.25" cy="17.5" r="1.5" /></Svg>
);
export const ClockIcon = (p) => (
  <Svg {...p}><circle {...soft} cx="12" cy="12" r="8.5" /><path style={accent} d="M12 7.250V12l3.25 2" /></Svg>
);
export const ActivityIcon = (p) => (
  <Svg {...p}><rect {...soft} x="3" y="3.5" width="18" height="17" rx="3.25" /><path style={accent} d="M6.25 12.250H9l1.9-4.5 2.7 8.25 1.9-3.750h2.25" /></Svg>
);
export const LayersIcon = (p) => (
  <Svg {...p}><path {...soft} d="m12 3.5 8.5 4.500L12 12.5 3.5 8z" /><path style={accent} d="m3.5 12.25 8.5 4.5 8.5-4.5" /><path d="m3.5 16.25 8.5 4.5 8.5-4.5" /></Svg>
);
export const DoneIcon = (p) => (
  <Svg {...p}><circle {...soft} cx="12" cy="12" r="8.5" /><path style={accent} d="m8.25 12.25 2.6 2.6 5-5.4" /></Svg>
);
