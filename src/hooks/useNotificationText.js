import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useEnumLabel } from "../i18n/helpers";
import { knownNotification } from "../utils/notification-text";

/** Returns (notification) => { title, message } in the active language. */
export default function useNotificationText() {
  const { t } = useTranslation("common");
  const enumLabel = useEnumLabel();
  return useCallback(
    (notification) => {
      const known = knownNotification(notification);
      if (!known) return { title: notification.title, message: notification.message };
      return {
        title: t(`notifications.texts.${known.kind}.title`),
        message: t(`notifications.texts.${known.kind}.message`, {
          name: known.name,
          job: known.job,
          status: known.status && enumLabel("applicationStatus", known.status),
        }),
      };
    },
    [t, enumLabel]
  );
}
