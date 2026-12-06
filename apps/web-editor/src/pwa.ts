interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let installPrompt: BeforeInstallPromptEvent | null = null;

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event as BeforeInstallPromptEvent;
    window.dispatchEvent(new CustomEvent("udf:install-ready"));
  });
}

/** True when the browser has offered an install prompt. */
export function isInstallAvailable(): boolean {
  return installPrompt !== null;
}

/** Opens the browser's native install prompt. */
export function promptInstall(): void {
  if (!installPrompt) return;
  const prompt = installPrompt;
  installPrompt = null;
  prompt.prompt();
  prompt.userChoice.finally(() => {
    window.dispatchEvent(new CustomEvent("udf:install-consumed"));
  });
}

/** Registers the editor service worker and announces available updates. */
export function registerServiceWorker(): void {
  if (import.meta.env.DEV) return;
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

  window.addEventListener("load", () => {
    const base = import.meta.env.BASE_URL;
    navigator.serviceWorker
      .register(`${base}sw.js`, { scope: base })
      .then((registration) => {
        const announce = () => {
          if (navigator.serviceWorker.controller) {
            window.dispatchEvent(new CustomEvent("udf:update-ready"));
          }
        };

        registration.addEventListener("updatefound", () => {
          const worker = registration.installing;
          if (!worker) return;
          worker.addEventListener("statechange", () => {
            if (worker.state === "installed") announce();
          });
        });

        if (registration.waiting) announce();

        const update = () => registration.update().catch(() => {});
        window.addEventListener("focus", update);
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible") update();
        });
        window.setInterval(update, 30 * 60 * 1000);
      })
      .catch(() => {
        // The editor keeps working without a service worker.
      });
  });
}
