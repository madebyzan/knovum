/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly KNOVUM_CLOUD_API_URL: string;
  readonly KNOVUM_CLOUD_ASSETS_URL: string;
  readonly KNOVUM_CLOUD_WEB_URL: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module "*.vue" {
  import type { DefineComponent } from "vue";
  const component: DefineComponent<Record<string, unknown>, Record<string, unknown>, unknown>;

  export default component;
}
