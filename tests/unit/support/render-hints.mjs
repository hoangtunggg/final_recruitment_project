// Renders a hint component to static HTML with the real vi/en cvStudio resources (esbuild bundles the component, react and i18next).
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = resolve(fileURLToPath(new URL("../../../", import.meta.url)));
const cache = new Map();

/** @param {string} file component path under src/components/cv-studio, e.g. "BulletHints.jsx" */
export async function loadRenderer(file) {
  if (cache.has(file)) return cache.get(file);
  const dir = mkdtempSync(join(tmpdir(), "hints-ui-"));
  const entry = join(dir, "entry.jsx");
  writeFileSync(entry, `
    import React from "react";
    import { renderToStaticMarkup } from "react-dom/server";
    import i18next from "i18next";
    import { I18nextProvider, initReactI18next } from "react-i18next";
    import Component from ${JSON.stringify(join(root, "src/components/cv-studio", file))};
    import vi from ${JSON.stringify(join(root, "src/i18n/locales/vi/cvStudio.json"))};
    import en from ${JSON.stringify(join(root, "src/i18n/locales/en/cvStudio.json"))};
    export function render(props, lng = "vi") {
      const i18n = i18next.createInstance();
      i18n.use(initReactI18next).init({ resources: { vi: { cvStudio: vi }, en: { cvStudio: en } }, lng, ns: ["cvStudio"], defaultNS: "cvStudio", interpolation: { escapeValue: false }, react: { useSuspense: false } });
      return renderToStaticMarkup(<I18nextProvider i18n={i18n}><Component {...props} /></I18nextProvider>);
    }
  `);
  const out = join(dir, "out.cjs");
  await build({
    entryPoints: [entry], outfile: out, bundle: true, platform: "node", format: "cjs", jsx: "automatic", logLevel: "silent",
    loader: { ".png": "dataurl" }, define: { "process.env.NODE_ENV": '"production"', "import.meta.env": "{}" }, absWorkingDir: root, nodePaths: [join(root, "node_modules")],
  });
  const mod = createRequire(import.meta.url)(out);
  rmSync(dir, { recursive: true, force: true });
  cache.set(file, mod.render);
  return mod.render;
}

export const readSrc = (path) => readFileSync(join(root, "src", path), "utf8");
