import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

/**
 * "Sign in with Google" button rendered by Google Identity Services (GIS).
 * GIS hands back an ID token ("credential"); the caller sends it to POST /api/auth/google,
 * where identity-service verifies it. No client secret lives in the browser.
 * Renders nothing when VITE_GOOGLE_CLIENT_ID is not set, so the form keeps working without it.
 */
const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;
const GIS_SRC = "https://accounts.google.com/gsi/client";

let gisScript; // one shared <script> load for the whole app
const loadGis = () => {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!gisScript) {
    gisScript = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = GIS_SRC;
      script.async = true;
      script.onload = resolve;
      script.onerror = () => {
        gisScript = null; // allow a retry on the next mount
        reject(new Error("Google Identity Services failed to load"));
      };
      document.head.appendChild(script);
    });
  }
  return gisScript;
};

/** Props: onCredential(credential) called after the user picks a Google account; text "signin_with" | "signup_with". */
const GoogleSignInButton = ({ onCredential, text = "signin_with", disabled = false }) => {
  const { t, i18n } = useTranslation("auth");
  const container = useRef(null);
  const callback = useRef(onCredential);
  const [failed, setFailed] = useState(false);

  // Keep the latest handler (it closes over form state) without re-initialising GIS on every render.
  useEffect(() => {
    callback.current = onCredential;
  }, [onCredential]);

  useEffect(() => {
    if (!CLIENT_ID) return undefined;
    let active = true;
    loadGis()
      .then(() => {
        if (!active || !container.current) return;
        window.google.accounts.id.initialize({
          client_id: CLIENT_ID,
          callback: (response) => callback.current(response.credential),
          ux_mode: "popup",
          context: text === "signup_with" ? "signup" : "signin",
        });
        window.google.accounts.id.renderButton(container.current, {
          type: "standard",
          theme: "outline",
          size: "large",
          shape: "rectangular",
          text,
          logo_alignment: "center",
          width: Math.min(400, container.current.offsetWidth || 400),
          locale: i18n.language?.startsWith("en") ? "en" : "vi",
        });
      })
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [text, i18n.language]);

  if (!CLIENT_ID) return null;

  return (
    <div className="space-y-4" data-testid="google-sign-in">
      <div className="flex items-center gap-3 text-xs font-semibold uppercase tracking-wide text-muted">
        <span className="h-px flex-1 bg-line" />
        {t("google.divider")}
        <span className="h-px flex-1 bg-line" />
      </div>
      {failed ? (
        <p className="text-center text-sm text-muted">{t("google.unavailable")}</p>
      ) : (
        <div
          ref={container}
          aria-busy={disabled}
          className={disabled ? "pointer-events-none flex min-h-11 justify-center opacity-60" : "flex min-h-11 justify-center"}
        />
      )}
    </div>
  );
};

export default GoogleSignInButton;
