import { useTranslation } from "react-i18next";
import { FiMenu } from "react-icons/fi";
import AdminNotificationsMenu from "./AdminNotificationsMenu";
import ThemeToggle from "../common/ThemeToggle";
import LanguageToggle from "../common/LanguageToggle";
import WorkspaceTopBar from "../common/WorkspaceTopBar";

/**
 * Admin top bar: the only header layer of an admin page. The page title and actions come from `ui/PageHeader`
 * (portalled into the title slot); this component only owns the mobile menu button and the language / theme /
 * notification controls. The sidebar collapse control lives in the sidebar itself.
 */
const AdminHeader = ({ toggleSidebar, sidebarOpen = false, slotRef }) => {
  const { t } = useTranslation("admin");
  return (
    <WorkspaceTopBar
      slotRef={slotRef}
      stickyTop="top-1.5"
      leading={
        <button
          type="button"
          onClick={toggleSidebar}
          aria-controls="admin-navigation"
          aria-expanded={sidebarOpen}
          data-testid="admin-sidebar-toggle"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center text-muted hover:text-ink rounded-control hover:bg-tint lg:hidden"
          aria-label={t("header.toggleSidebar")}
        >
          <FiMenu className="w-6 h-6" />
        </button>
      }
    >
      <LanguageToggle size="sm" />
      <ThemeToggle size="sm" />
      <AdminNotificationsMenu />
    </WorkspaceTopBar>
  );
};

export default AdminHeader;
