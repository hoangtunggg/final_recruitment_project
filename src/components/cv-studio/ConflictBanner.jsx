import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui";

/**
 * 409: the server has a newer revision. Offers: load the latest (drops local edits, warned), copy the local content to
 * the clipboard, or keep looking at the local copy. It never saves over the newer revision by itself.
 */
const ConflictBanner = ({ conflict, localContent, onLoadLatest, onDismiss }) => {
  const { t } = useTranslation("cvStudio");
  const [copied, setCopied] = useState(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(localContent, null, 2));
      setCopied("ok");
    } catch {
      setCopied("fail");
    }
  };

  return (
    <div role="alert" className="rounded-card border border-warning/40 bg-warning/10 p-4" data-testid="conflict-banner">
      <h2 className="font-bold text-ink">{t("conflict.title")}</h2>
      <p className="mt-1 text-sm text-ink">
        {conflict.currentRevision === null ? t("conflict.withoutRevision") : t("conflict.withRevision", { revision: conflict.currentRevision })}
      </p>
      <p className="mt-1 text-sm text-muted">{t("conflict.loadLatestWarn")}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={onLoadLatest} data-testid="conflict-load-latest">
          {t("conflict.loadLatest")}
        </Button>
        <Button size="sm" variant="outline" onClick={copy} data-testid="conflict-copy">
          {t("conflict.copyLocal")}
        </Button>
        <Button size="sm" variant="ghost" onClick={onDismiss}>
          {t("conflict.keepEditing")}
        </Button>
        {copied && (
          <span role="status" className="text-sm text-ink">
            {copied === "ok" ? t("conflict.copied") : t("conflict.copyFailed")}
          </span>
        )}
      </div>
    </div>
  );
};

export default ConflictBanner;
