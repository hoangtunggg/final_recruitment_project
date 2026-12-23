import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useNotifications } from "../../context/NotificationContext";
import { useLocale } from "../../i18n/helpers";
import { formatDateTime, formatTimeOfDay, isYesterday } from "../../utils/format-date-time";
import useNotificationText from "../../hooks/useNotificationText";
import { notificationPath } from "../../utils/notification-text";
import {
  FiBell,
  FiCheck,
  FiX,
  FiClock,
  FiBriefcase,
  FiCheckCircle,
} from "react-icons/fi";

const NotificationDropdown = () => {
  const { t } = useTranslation("common");
  const locale = useLocale();
  const navigate = useNavigate();
  const textOf = useNotificationText();
  const {
    notifications,
    unreadCount,
    markAsRead,
    markAllAsRead,
    deleteNotification,
  } = useNotifications();
  const [isOpen, setIsOpen] = useState(false);

  const getNotificationIcon = (type) => {
    switch (type) {
      case "job_alert":
        return <FiBriefcase className="h-4 w-4 text-primary-text" />;
      case "application_status":
      case "application_update":
      case "success":
        return <FiCheckCircle className="h-4 w-4 text-success" />;
      default:
        return <FiBell className="h-4 w-4 text-muted" />;
    }
  };

  // The bar marks what still needs reading; red is kept for urgent notifications
  const barColor = ({ read, priority }) => {
    if (read) return "border-l-transparent";
    return priority === "high" ? "border-l-danger" : "border-l-primary-600";
  };

  const formatTime = (timestamp) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diffInMinutes = Math.floor((now - date) / (1000 * 60));

    if (diffInMinutes < 1) return t("notifications.justNow");
    if (diffInMinutes < 60) return t("notifications.minutesAgo", { n: diffInMinutes });
    if (diffInMinutes < 1440)
      return t("notifications.hoursAgo", { n: Math.floor(diffInMinutes / 60) });
    if (isYesterday(date, now)) return `${t("notifications.yesterday")} ${formatTimeOfDay(date, locale)}`;
    return formatDateTime(date, locale);
  };

  const handleNotificationClick = (notification) => {
    if (!notification.read) {
      markAsRead(notification.id);
    }
    setIsOpen(false);
    const path = notificationPath(notification.link);
    if (path) navigate(path);
  };

  return (
    <div className="relative">
      {/* Notification Bell */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="relative inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-control text-ink transition-colors hover:bg-tint"
        aria-label={t("notifications.title")}
        aria-expanded={isOpen}
      >
        <FiBell className="h-5 w-5" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-brand-red text-xs font-bold text-white">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {/* Dropdown */}
      {isOpen && (
        <>
          {/* Backdrop */}
          <div
            className="fixed inset-0 z-10"
            onClick={() => setIsOpen(false)}
          />

          {/* Dropdown Content */}
          <div className="fixed inset-x-4 top-20 z-20 overflow-hidden sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96 rounded-card border border-tint-line bg-surface shadow-card">
            {/* Header */}
            <div className="flex items-center justify-between gap-3 border-b border-line py-2 pl-4 pr-2">
              <h3 className="whitespace-nowrap font-semibold text-ink">{t("notifications.title")}</h3>
              <div className="flex items-center gap-1">
                {unreadCount > 0 && (
                  <button
                    onClick={markAllAsRead}
                    className="min-h-11 cursor-pointer whitespace-nowrap text-sm font-medium text-primary-text transition-colors hover:underline"
                  >
                    {t("notifications.markAllRead")}
                  </button>
                )}
                <button
                  onClick={() => setIsOpen(false)}
                  className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-control text-muted hover:text-ink"
                  aria-label={t("notifications.close")}
                >
                  <FiX className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Notifications List */}
            <div className="max-h-96 overflow-y-auto">
              {notifications.length === 0 ? (
                <div className="p-8 text-center text-muted">
                  <FiBell className="mx-auto mb-2 h-8 w-8 text-line-strong" aria-hidden="true" />
                  <p>{t("notifications.empty")}</p>
                </div>
              ) : (
                notifications.map((notification) => {
                  const { title, message } = textOf(notification);
                  return (
                    <div
                      key={notification.id}
                      onClick={() => handleNotificationClick(notification)}
                      onKeyDown={(event) => {
                        if (event.target !== event.currentTarget) return;
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          handleNotificationClick(notification);
                        }
                      }}
                      role="button"
                      tabIndex={0}
                      aria-label={t("notifications.open", { title })}
                      className={`border-l-4 border-t border-t-line first:border-t-0 ${barColor(notification)} ${
                        !notification.read ? "bg-primary-50 dark:bg-primary-900/30" : "bg-surface"
                      } cursor-pointer transition-colors hover:bg-tint`}
                    >
                      <div className="p-4">
                        <div className="flex items-start gap-3">
                          <div className="flex-shrink-0 mt-1">
                            {getNotificationIcon(notification.type)}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between">
                              <div className="flex-1">
                                <p className="text-sm font-medium text-ink">
                                  {title}
                                </p>
                                <p className="mt-1 text-sm text-muted">
                                  {message}
                                </p>
                                <div className="mt-2 flex items-center gap-2">
                                  <FiClock className="h-3 w-3 text-muted" aria-hidden="true" />
                                  <span className="text-xs text-muted">
                                    {formatTime(notification.timestamp)}
                                  </span>
                                  {!notification.read && (
                                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary-text">
                                      <span className="h-2 w-2 rounded-full bg-primary-500"></span>
                                      {t("notifications.new")}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  deleteNotification(notification.id);
                                }}
                                aria-label={t("notifications.delete", { title })}
                                className="flex-shrink-0 cursor-pointer p-1 text-muted transition-colors hover:text-danger"
                              >
                                <FiX className="h-3 w-3" aria-hidden="true" />
                              </button>
                            </div>
                            {!notification.read && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  markAsRead(notification.id);
                                }}
                                aria-label={t("notifications.markReadAria", { title })}
                                className="mt-2 flex cursor-pointer items-center gap-1 text-xs font-medium text-primary-text transition-colors hover:underline"
                              >
                                <FiCheck className="h-3 w-3" aria-hidden="true" />
                                {t("notifications.markRead")}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default NotificationDropdown;
