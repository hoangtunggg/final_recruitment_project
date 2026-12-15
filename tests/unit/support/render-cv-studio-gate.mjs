// Renders CvStudioGate (spec 021 T031) to static HTML inside a RuntimeFlagsContext value and a router, with the real vi/en resources.
// esbuild bundles the page, react and i18next; `import.meta.env` is {} so the build flags are all off. The CV Studio page itself is a
// lazy chunk: in static markup it stays on the Suspense fallback, which is what "the gate let the page through" looks like here.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = resolve(fileURLToPath(new URL("../../../", import.meta.url)));
let cached = null;

/** @returns render(contextValue, lng = "vi") -> static HTML; contextValue = { runtime, loaded } like RuntimeFlagsContext */
export async function loadGateRenderer() {
  if (cached) return cached;
  const dir = mkdtempSync(join(tmpdir(), "cv-studio-gate-"));
  const entry = join(dir, "entry.jsx");
  writeFileSync(entry, `
    import React, { Suspense } from "react";
    import { renderToStaticMarkup } from "react-dom/server";
    import { MemoryRouter } from "react-router-dom";
    import i18next from "i18next";
    import { I18nextProvider, initReactI18next } from "react-i18next";
    import CvStudioGate from ${JSON.stringify(join(root, "src/pages/cv-studio/CvStudioGate.jsx"))};
    import { RuntimeFlagsContext } from ${JSON.stringify(join(root, "src/context/runtime-flags-context.js"))};
    import cvStudioVi from ${JSON.stringify(join(root, "src/i18n/locales/vi/cvStudio.json"))};
    import cvStudioEn from ${JSON.stringify(join(root, "src/i18n/locales/en/cvStudio.json"))};
    export function render(value, lng = "vi") {
      const i18n = i18next.createInstance();
      i18n.use(initReactI18next).init({
        resources: { vi: { cvStudio: cvStudioVi }, en: { cvStudio: cvStudioEn } },
        lng, ns: ["cvStudio"], defaultNS: "cvStudio", interpolation: { escapeValue: false }, react: { useSuspense: false },
      });
      return renderToStaticMarkup(
        <I18nextProvider i18n={i18n}>
          <MemoryRouter>
            <RuntimeFlagsContext.Provider value={value}>
              <Suspense fallback={<i data-testid="page-chunk-pending" />}><CvStudioGate /></Suspense>
            </RuntimeFlagsContext.Provider>
          </MemoryRouter>
        </I18nextProvider>
      );
    }
  `);
  const out = join(dir, "out.cjs");
  await build({
    entryPoints: [entry], outfile: out, bundle: true, platform: "node", format: "cjs", jsx: "automatic", logLevel: "silent",
    loader: { ".png": "dataurl", ".svg": "dataurl", ".css": "empty" }, define: { "process.env.NODE_ENV": '"production"', "import.meta.env": "{}" },
    absWorkingDir: root, nodePaths: [join(root, "node_modules")],
  });
  const mod = createRequire(import.meta.url)(out);
  rmSync(dir, { recursive: true, force: true });
  cached = mod.render;
  return cached;
}
