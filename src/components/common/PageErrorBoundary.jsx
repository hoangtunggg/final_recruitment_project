import { Component } from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router-dom";
import { FiRefreshCw } from "react-icons/fi";
import { isReloading } from "../../utils/stale-chunk-reload";
import { Button, EmptyState } from "../ui";

const PageErrorMessage = () => {
  const { t } = useTranslation("common");
  return (
    <div className="mx-auto max-w-2xl px-5 py-24" role="alert" data-testid="page-error">
      <EmptyState
        title={t("states.pageErrorTitle")}
        description={t("states.pageErrorText")}
        action={
          // A real reload: React keeps a failed page file as failed, so rendering again cannot bring it back.
          <Button leftIcon={<FiRefreshCw aria-hidden="true" />} onClick={() => window.location.reload()}>
            {t("states.reloadPage")}
          </Button>
        }
      />
    </div>
  );
};

class Boundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidUpdate(previous) {
    // Another page was opened: try to show it.
    if (this.state.failed && previous.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return isReloading() ? this.props.fallback : <PageErrorMessage />;
  }
}

/** A page that fails to load or to render shows a message with a reload button instead of an empty screen. */
const PageErrorBoundary = ({ children, fallback }) => {
  const { pathname } = useLocation();
  return (
    <Boundary resetKey={pathname} fallback={fallback}>
      {children}
    </Boundary>
  );
};

export default PageErrorBoundary;
