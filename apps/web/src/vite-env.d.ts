/// <reference types="vite/client" />

interface ImportMetaEnv {
    readonly VITE_GOOGLE_API_KEY: string;
    /** Google Cloud project number, for the Picker's setAppId (optional). */
    readonly VITE_GOOGLE_APP_ID?: string;
    // adicione outras variáveis VITE_ se precisar
  }
  
  interface ImportMeta {
    readonly env: ImportMetaEnv;
  }
  