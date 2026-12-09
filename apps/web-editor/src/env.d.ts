/// <reference types="vite/client" />

import type { UdfDocument } from "@udf-js/core";

declare module "*.ttf?url" {
  const url: string;
  export default url;
}

declare global {
  const __APP_VERSION__: string;

  interface Window {
    /** Same-window/iframe API for host applications such as Akis and CDR Analiz. */
    UdfJsEditor?: {
      version: string;
      openModel: (model: UdfDocument, fileName?: string) => void;
      openUdf: (bytes: Uint8Array | ArrayBuffer, fileName?: string) => Promise<boolean>;
      getModel: () => UdfDocument;
      getFileName: () => string;
      save: () => Promise<Uint8Array | undefined>;
      sendToHost: () => Promise<void>;
      exportPdf: () => Promise<void>;
      exportWord: () => Promise<void>;
    };
  }
}
