import { createApp } from "vue";

import { i18n } from "../../foundation/i18n/instance";
import { installQuickCaptureAppearance } from "./quick-capture-appearance";
import QuickCaptureApp from "./QuickCaptureApp.vue";

// oxlint-disable-next-line import/no-unassigned-import
import "./quick-capture.css";

async function bootstrap(): Promise<void> {
  await installQuickCaptureAppearance();
  const app = createApp(QuickCaptureApp);
  app.use(i18n);
  app.mount("#quick-capture-app");
}

void bootstrap();
