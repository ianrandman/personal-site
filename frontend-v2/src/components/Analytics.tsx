import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { isAnalyticsEnabled, parseRouteAnalytics, trackPageView } from '../lib/analytics';

function isDaySpecificBlogTitle(title: string): boolean {
  return title.includes(' | Blog | ') && !title.startsWith('Blog | ');
}

export default function Analytics() {
  const { pathname, search } = useLocation();

  useEffect(() => {
    const route = parseRouteAnalytics(pathname);
    if (!isAnalyticsEnabled() || route.excluded) return undefined;

    let sent = false;
    const send = () => {
      if (sent) return;
      sent = true;
      trackPageView(pathname, search, route.params);
    };

    if (!route.waitForBlogDayTitle) {
      // Defer slightly so React.lazy routes and MainLayout's <title> finish rendering
      // before reading document.title (and transient redirects cancel before sending).
      const timer = window.setTimeout(send, 150);
      return () => window.clearTimeout(timer);
    }

    const prevTitle = document.title;
    let observer: MutationObserver | null = null;
    let settleTimer: number | null = null;

    const cleanup = () => {
      observer?.disconnect();
      observer = null;
      if (settleTimer !== null) {
        window.clearTimeout(settleTimer);
        settleTimer = null;
      }
      window.clearTimeout(fallbackTimer);
    };

    const checkTitle = () => {
      if (sent) return;
      if (document.title !== prevTitle && isDaySpecificBlogTitle(document.title)) {
        observer?.disconnect();
        observer = null;
        if (settleTimer === null) {
          settleTimer = window.setTimeout(() => {
            send();
            cleanup();
          }, 50);
        }
      }
    };

    observer = new MutationObserver(checkTitle);
    observer.observe(document.head, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    // Fallback in case the activity request is slow or returns 404.
    const fallbackTimer = window.setTimeout(() => {
      send();
      cleanup();
    }, 2500);

    return cleanup;
  }, [pathname, search]);

  return null;
}
