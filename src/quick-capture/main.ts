import "../styles/tokens.css";

import { createApp } from "vue";

import { ensureLocaleLoaded, i18n, systemLocale, type AppLocale } from "../foundation/i18n/instance";
import QuickCaptureApp from "./QuickCaptureApp.vue";
import { readPreferredAppearance } from "./quick-capture-ipc";

function applyTheme(theme?: string) {
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const dark = theme === "dark" || (theme !== "light" && prefersDark);
  document.documentElement.classList.toggle("dark", dark);
}

async function bootstrap() {
  const prefs = await readPreferredAppearance();
  applyTheme(prefs.theme);

  const resolvedLocale: AppLocale =
    prefs.locale && prefs.locale !== "system"
      ? (prefs.locale as AppLocale)
      : systemLocale(navigator.language);
  await ensureLocaleLoaded(resolvedLocale);
  i18n.global.locale.value = resolvedLocale;

  const app = createApp(QuickCaptureApp);
  app.use(i18n);
  app.mount("#quick-capture-app");
}

void bootstrap();
