import { mountRallioAssistant, type HostPage, type RallioAssistantHandle, type RallioAssistantOptions } from './widget.js';

/**
 * Rallio Assistant embed.
 *
 *   <script src="https://<gateway>/rallio/embed.js" defer></script>
 *   <script>
 *     window.RallioAssistant.init({
 *       getSessionToken: () => rallioAuth.getAssistantToken(), // RS256 JWT from Rallio auth
 *       page: { route: location.pathname, title: 'Calendar' },
 *     });
 *     // on every in-app navigation:
 *     window.RallioAssistant.setPage({ route: location.pathname, title: 'Reviews' });
 *   </script>
 *
 * The Gateway defaults to the origin embed.js was loaded from.
 */

export type InitOptions = Omit<RallioAssistantOptions, 'gatewayUrl'> & { gatewayUrl?: string };

const scriptOrigin = (() => {
  const src = (document.currentScript as HTMLScriptElement | null)?.src;
  try {
    return src ? new URL(src).origin : location.origin;
  } catch {
    return location.origin;
  }
})();

let instance: RallioAssistantHandle | undefined;
let pendingPage: HostPage | undefined;

const api = {
  init(options: InitOptions): RallioAssistantHandle {
    if (typeof options?.getSessionToken !== 'function') {
      throw new Error('[rallio-assistant] init needs getSessionToken() from Rallio auth');
    }
    instance?.destroy();
    const page = options.page ?? pendingPage;
    instance = mountRallioAssistant({
      ...options,
      gatewayUrl: options.gatewayUrl ?? scriptOrigin,
      ...(page ? { page } : {}),
    });
    pendingPage = undefined;
    return instance;
  },
  /** Call on every in-app navigation so answers and suggestions follow the page. */
  setPage(page: HostPage): void {
    if (instance) instance.setPage(page);
    else pendingPage = page;
  },
  open: () => instance?.open(),
  close: () => instance?.close(),
  destroy(): void {
    instance?.destroy();
    instance = undefined;
  },
};

declare global {
  interface Window {
    RallioAssistant?: typeof api & { q?: Array<[keyof typeof api, unknown]> };
  }
}

// Calls queued by a loader snippet before this script arrived.
const queued = window.RallioAssistant?.q ?? [];
window.RallioAssistant = api;
for (const [method, arg] of queued) {
  (api[method] as (value: unknown) => unknown)(arg);
}

export default api;
