import useInterviewNumber from "../../../hooks/useInterviewNumber";
import { scoreTone } from "../interview-score-bands";

// Bar colour by score band so a weak 3,3 does not look like a good 7,0.
const BAR = { danger: "bg-danger", warning: "bg-warning", primary: "bg-primary-500" };

/** label + 0-10 bar (coloured by band) + number. */
const ReportScoreRow = ({ label, score }) => {
  const num = useInterviewNumber();
  const width = `${Math.max(0, Math.min(10, score ?? 0)) * 10}%`;
  return (
    <div className="my-2 grid grid-cols-[1fr_1fr_40px] items-center gap-3.5 font-normal sm:grid-cols-[220px_1fr_44px]">
      <span>{label}</span>
      <span className="h-2 overflow-hidden rounded-full bg-primary-500/15" aria-hidden="true">
        <i className={`block h-full rounded-full ${BAR[scoreTone(score)] || BAR.primary}`} style={{ width }} />
      </span>
      <b className="text-right">{num(score)}</b>
    </div>
  );
};

export default ReportScoreRow;
