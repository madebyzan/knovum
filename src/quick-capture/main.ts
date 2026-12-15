import "../styles/tokens.css";

import { createApp } from "vue";

import { i18n } from "../foundation/i18n/instance";
import QuickCaptureApp from "./QuickCaptureApp.vue";
import { syncQuickCaptureAppearance } from "./quick-capture-appearance";

async function bootstrap() {
  await syncQuickCaptureAppearance();
  const app = createApp(QuickCaptureApp);
  app.use(i18n);
  app.mount("#quick-capture-app");
}

void bootstrap();
