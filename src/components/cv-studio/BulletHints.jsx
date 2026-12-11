import HintList from "./HintList";

/** Hints under one bullet row. The bullet's textarea points here with aria-describedby (see hintIdFor). */
const BulletHints = ({ id, view }) => <HintList id={id} view={view} testId="bullet-hints" />;

export default BulletHints;
