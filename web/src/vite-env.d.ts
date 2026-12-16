/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SHOW_CENTER_CIRCLE_BORDER?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
