/** Loading placeholder with the same footprint as the compact JobCard (no layout jump when data arrives). */
const JobSkeleton = () => (
  <div aria-hidden="true" className="min-h-36 animate-pulse rounded-card border border-line bg-surface p-4 shadow-sm">
    <div className="flex items-start gap-3">
      <div className="h-11 w-11 rounded-card bg-tint" />
      <div className="flex-1 space-y-2">
        <div className="h-4 w-4/5 rounded bg-tint" />
        <div className="h-3 w-1/3 rounded bg-tint" />
      </div>
    </div>
    <div className="mt-4 h-3 w-2/3 rounded bg-tint" />
    <div className="mt-2 h-3 w-1/2 rounded bg-tint" />
    <div className="mt-4 flex gap-2">
      <div className="h-5 w-16 rounded-pill bg-tint" />
      <div className="h-5 w-14 rounded-pill bg-tint" />
    </div>
  </div>
);

export default JobSkeleton;
