import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FiChevronRight, FiChevronDown, FiX, FiLogOut } from "react-icons/fi";
import {
  BellIcon,
  ChartIcon,
  DocumentIcon,
  HomeIcon,
  JobsIcon,
  PeopleIcon,
  SettingsIcon,
} from "../ui/workspace-icons";
import useAuth from "../../hooks/useAuth";
import SidebarCollapseButton from "../common/SidebarCollapseButton";
import { Brand, Button } from "../ui";

// Sidebar structure. `id` doubles as the section key used by AdminLayout (routes) and the test id.
// Items with `children` render as a collapsible group; labels live in admin.json under `nav.*`.
const NAV_ITEMS = [
  { id: "dashboard", icon: HomeIcon, labelKey: "nav.dashboard" },
  {
    group: "jobs",
    icon: JobsIcon,
    labelKey: "nav.jobManagement",
    children: [
      { id: "jobs", labelKey: "nav.allJobs" },
      { id: "add-job", labelKey: "nav.addJob" },
    ],
  },
  {
    group: "users",
    icon: PeopleIcon,
    labelKey: "nav.userManagement",
    children: [
      { id: "users", labelKey: "nav.allUsers" },
      { id: "employers", labelKey: "nav.employers" },
      { id: "companies", labelKey: "nav.companies" },
    ],
  },
  { id: "applications", icon: DocumentIcon, labelKey: "nav.applications" },
  { id: "reports", icon: ChartIcon, labelKey: "nav.reports" },
  { id: "notifications", icon: BellIcon, labelKey: "nav.notifications" },
  { id: "settings", icon: SettingsIcon, labelKey: "nav.settings" },
];

const ROW_BASE =
  "flex items-center w-full min-h-11 text-sm font-medium text-left rounded-control transition-colors duration-150";
const ROW_ACTIVE = "bg-tint text-primary-text font-semibold";
const ROW_IDLE = "text-ink hover:bg-tint";

const AdminSidebar = ({
  isOpen = true,
  toggleSidebar,
  activeSection,
  onSectionChange,
  collapsed = false, // icon-only rail (desktop only; AdminLayout passes false on mobile)
  onToggleCollapse, // desktop collapse/expand handler for the row above the user card
}) => {
  const { t } = useTranslation("admin");
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  // Track explicit manual toggles; a group defaults to open while one of its children is active.
  const [userToggle, setUserToggle] = useState({});

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  const getInitials = () => {
    if (user?.name) {
      const parts = user.name.trim().split(/\s+/);
      if (parts.length >= 2) {
        return (parts[0][0] + parts[1][0]).toUpperCase();
      }
      return user.name.slice(0, 2).toUpperCase();
    }
    if (user?.email) {
      return user.email.slice(0, 2).toUpperCase();
    }
    return "AD";
  };

  // Row padding/alignment: full row in the expanded sidebar, centered icon in the rail.
  const rowLayout = collapsed ? "justify-center px-0" : "px-4";
  const iconClass = `w-5 h-5 flex-shrink-0 ${collapsed ? "" : "mr-3"}`;
  // Rail rows show no text, so the label becomes the accessible name and the tooltip.
  const railLabelProps = (label) => (collapsed ? { "aria-label": label, title: label } : {});

  const isGroupOpen = (item) =>
    userToggle[item.group] !== undefined
      ? userToggle[item.group]
      : item.children.some((child) => child.id === activeSection);

  const toggleGroup = (item) => {
    const current = isGroupOpen(item);
    setUserToggle((prev) => ({ ...prev, [item.group]: !current }));
  };

  const handleSectionChange = (section) => {
    if (typeof onSectionChange === "function") {
      onSectionChange(section);
    }
  };

  const renderLeaf = (item) => {
    const active = activeSection === item.id;
    const Icon = item.icon;
    return (
      <button
        type="button"
        onClick={() => handleSectionChange(item.id)}
        aria-current={active ? "page" : undefined}
        data-testid={`admin-nav-${item.id}`}
        className={`${ROW_BASE} ${rowLayout} ${active ? ROW_ACTIVE : ROW_IDLE}`}
        {...railLabelProps(t(item.labelKey))}
      >
        <Icon className={iconClass} aria-hidden="true" />
        {!collapsed && <span className="truncate">{t(item.labelKey)}</span>}
      </button>
    );
  };

  const renderGroup = (item) => {
    const open = isGroupOpen(item);
    const groupActive = item.children.some((child) => child.id === activeSection);
    const submenuId = `admin-${item.group}-submenu`;
    const Icon = item.icon;
    return (
      <>
        <button
          type="button"
          // The rail has no room for a submenu: go straight to the group's first page.
          onClick={() => (collapsed ? handleSectionChange(item.children[0].id) : toggleGroup(item))}
          {...(collapsed ? {} : { "aria-expanded": open, "aria-controls": submenuId })}
          data-testid={`admin-nav-group-${item.group}`}
          className={`${ROW_BASE} ${collapsed ? rowLayout : "justify-between px-4"} ${groupActive ? "text-primary-text bg-tint/60" : ROW_IDLE}`}
          {...railLabelProps(t(item.labelKey))}
        >
          <span className="flex items-center min-w-0">
            <Icon className={iconClass} aria-hidden="true" />
            {!collapsed && <span className="truncate">{t(item.labelKey)}</span>}
          </span>
          {!collapsed &&
            (open ? (
              <FiChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <FiChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            ))}
        </button>
        {open && !collapsed && (
          <ul id={submenuId} className="mt-1 ml-6 space-y-1 pl-2 border-l border-line">
            {item.children.map((child) => {
              const active = activeSection === child.id;
              return (
                <li key={child.id}>
                  <button
                    type="button"
                    onClick={() => handleSectionChange(child.id)}
                    aria-current={active ? "page" : undefined}
                    data-testid={`admin-nav-${child.id}`}
                    className={`block w-full text-left px-3 py-2 min-h-10 text-sm rounded-control transition-colors duration-150 ${
                      active ? ROW_ACTIVE : "text-muted hover:bg-tint hover:text-ink"
                    }`}
                  >
                    {t(child.labelKey)}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </>
    );
  };

  return (
    <aside
      id="admin-navigation"
      aria-label={t("nav.ariaLabel")}
      data-testid="admin-sidebar"
      className={`fixed top-1.5 bottom-0 left-0 transform ${
        isOpen ? "translate-x-0" : "-translate-x-full"
      } ${
        collapsed ? "w-20" : "w-64"
      } overflow-x-hidden bg-surface border-r border-line z-50 flex flex-col justify-between transition-[transform,width] duration-300 ease-in-out motion-reduce:transition-none lg:translate-x-0`}
    >
      <div
        className={`flex items-center h-16 border-b border-line shrink-0 ${
          collapsed ? "justify-center px-0" : "justify-between px-4"
        }`}
      >
        {/* The rail keeps only the logo mark: hide Brand's wordmark span */}
        <Brand className={collapsed ? "[&>span]:hidden" : ""} />
        <button
          type="button"
          onClick={toggleSidebar}
          className="lg:hidden inline-flex h-11 w-11 items-center justify-center rounded-control text-muted hover:text-ink hover:bg-tint"
          aria-label={t("nav.closeSidebar")}
        >
          <FiX className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      <nav className="flex-1 px-4 py-6 overflow-y-auto overflow-x-hidden min-h-0">
        {!collapsed && (
          <p className="px-4 mb-3 text-xs font-semibold uppercase tracking-wider text-muted truncate">
            {t("nav.panelTitle")}
          </p>
        )}
        <ul className="space-y-1.5">
          {NAV_ITEMS.map((item) => (
            <li key={item.id || item.group}>
              {item.children ? renderGroup(item) : renderLeaf(item)}
            </li>
          ))}
        </ul>
      </nav>

      {/* Profile & logout at the bottom of the sidebar */}
      <div className={`border-t border-line bg-tint/50 shrink-0 ${collapsed ? "p-3" : "p-4"}`}>
        <SidebarCollapseButton
          collapsed={collapsed}
          onToggle={onToggleCollapse}
          controls="admin-navigation"
          label={t(collapsed ? "header.expandSidebar" : "header.collapseSidebar")}
          testId="admin-sidebar-collapse"
        />
        <div
          className={
            collapsed
              ? "flex justify-center mb-3"
              : "flex items-center space-x-3 mb-3 p-2.5 bg-surface rounded-xl border border-line"
          }
        >
          <div
            title={collapsed ? user?.name || t("nav.adminFallback") : undefined}
            className="w-10 h-10 rounded-lg bg-primary-600 text-white flex items-center justify-center font-bold text-xs tracking-wider shrink-0"
          >
            {getInitials()}
          </div>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-ink truncate">
                {user?.name || t("nav.adminFallback")}
              </p>
              <p className="text-xs text-muted truncate">{user?.email || "admin@system.local"}</p>
              <span className="inline-block mt-0.5 px-1.5 text-[10px] uppercase font-bold tracking-wider rounded bg-tint text-primary-text">
                {t("common:enums.userRole.admin")}
              </span>
            </div>
          )}
        </div>

        <Button
          variant="outline"
          size={collapsed ? "md" : "sm"}
          fullWidth
          onClick={handleLogout}
          data-testid="admin-logout"
          leftIcon={<FiLogOut className="w-4 h-4" aria-hidden="true" />}
          className={`!border-danger/40 !text-danger hover:!bg-danger/10 ${collapsed ? "!px-0" : ""}`}
          {...railLabelProps(t("common:nav.signOut"))}
        >
          {!collapsed && t("common:nav.signOut")}
        </Button>
      </div>
    </aside>
  );
};

export default AdminSidebar;
