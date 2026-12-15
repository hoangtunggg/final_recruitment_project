// Renders a component of src/components/admin/settings to static HTML with the real vi/en adminOps resources
// (esbuild bundles the component, react and i18next; same approach as render-hints.mjs, which is tied to the cv-studio folder).
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = resolve(fileURLToPath(new URL("../../../", import.meta.url)));
const cache = new Map();

/**
 * @param {string} file module under src/components/admin/settings, e.g. "ScoringDefaultsForm.jsx"
 * @param {string} exportName the component to render: "default" or a named export such as "FlagRow"
 * @returns render(props, lng = "vi") -> static HTML
 */
export async function loadRenderer(file, exportName = "default") {
  const cacheKey = `${file}#${exportName}`;
  if (cache.has(cacheKey)) return cache.get(cacheKey);
  const dir = mkdtempSync(join(tmpdir(), "admin-settings-ui-"));
  const entry = join(dir, "entry.jsx");
  writeFileSync(entry, `
    import React from "react";
    import { renderToStaticMarkup } from "react-dom/server";
    import i18next from "i18next";
    import { I18nextProvider, initReactI18next } from "react-i18next";
    import * as Module from ${JSON.stringify(join(root, "src/components/admin/settings", file))};
    const Component = Module[${JSON.stringify(exportName)}];
    import vi from ${JSON.stringify(join(root, "src/i18n/locales/vi/adminOps.json"))};
    import en from ${JSON.stringify(join(root, "src/i18n/locales/en/adminOps.json"))};
    export function render(props, lng = "vi") {
      const i18n = i18next.createInstance();
      i18n.use(initReactI18next).init({ resources: { vi: { adminOps: vi }, en: { adminOps: en } }, lng, ns: ["adminOps"], defaultNS: "adminOps", interpolation: { escapeValue: false }, react: { useSuspense: false } });
      return renderToStaticMarkup(<I18nextProvider i18n={i18n}><Component {...props} /></I18nextProvider>);
    }
  `);
  const out = join(dir, "out.cjs");
  await build({
    entryPoints: [entry], outfile: out, bundle: true, platform: "node", format: "cjs", jsx: "automatic", logLevel: "silent",
    define: { "process.env.NODE_ENV": '"production"', "import.meta.env": "{}" }, absWorkingDir: root, nodePaths: [join(root, "node_modules")],
  });
  const mod = createRequire(import.meta.url)(out);
  rmSync(dir, { recursive: true, force: true });
  cache.set(cacheKey, mod.render);
  return mod.render;
}
