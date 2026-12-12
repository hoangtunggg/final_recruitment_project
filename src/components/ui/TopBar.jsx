import { cx } from "./ui-styles";

/**
 * Thin brand strip across the top of every page: a teal gradient in the brand colour (it used to be the 5 Figma
 * colours, which clashed with the teal UI). Props: className (e.g. "h-1.5" to make it thinner). Decorative, hidden
 * from assistive tech.
 */
const TopBar = ({ className = "" }) => (
  <div aria-hidden="true" data-testid="brand-top-bar" className={cx("h-2.5 w-full bg-gradient-to-r from-primary-400 via-primary-500 to-primary-700", className)} />
);

export default TopBar;
