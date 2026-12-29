import { rides } from '../data/rides';

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

const TRACKING_ID = import.meta.env.VITE_GA_TRACKING_ID as string | undefined;
const ALLOWED_HOSTS = new Set(['www.ianrandman.com']);
const KNOWN_RIDES = new Set(rides.map((r) => r.codename));

let initialized = false;

export interface RouteAnalytics {
  excluded: boolean;
  waitForBlogDayTitle: boolean;
  params: Record<string, string | number | boolean>;
}

export function isAnalyticsEnabled(): boolean {
  return (
    typeof window !== 'undefined' &&
    import.meta.env.PROD &&
    Boolean(TRACKING_ID) &&
    ALLOWED_HOSTS.has(window.location.hostname)
  );
}

export function parseRouteAnalytics(pathname: string): RouteAnalytics {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;

  if (
    normalized === '/admin' ||
    normalized.startsWith('/admin/') ||
    normalized === '/routeMap' ||
    normalized === '/blog' ||
    normalized.startsWith('/blog/')
  ) {
    return { excluded: true, waitForBlogDayTitle: false, params: {} };
  }

  const parts = normalized.split('/').filter(Boolean);
  if (parts[0] === 'rides' && parts[1] && KNOWN_RIDES.has(parts[1])) {
    const codename = parts[1];
    // Redirect-only paths: /rides/<trip> -> /blog -> /blog/<latest_id>
    if (parts.length === 2 || (parts.length === 3 && parts[2] === 'blog')) {
      return { excluded: true, waitForBlogDayTitle: false, params: {} };
    }
    if (parts.length === 4 && parts[2] === 'blog') {
      return {
        excluded: false,
        waitForBlogDayTitle: true,
        params: {
          content_group: codename,
          trip_codename: codename,
          trip_section: 'blog',
          activity_id: parts[3],
        },
      };
    }
    if (parts.length === 3 && parts[2] === 'route-map') {
      return {
        excluded: false,
        waitForBlogDayTitle: false,
        params: {
          content_group: codename,
          trip_codename: codename,
          trip_section: 'route-map',
        },
      };
    }
  }

  return {
    excluded: false,
    waitForBlogDayTitle: false,
    params: { content_group: 'site' },
  };
}

function ensureGtagInitialized(trackingId: string) {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  window.dataLayer = window.dataLayer || [];
  if (!window.gtag) {
    window.gtag = function gtag() {
      // gtag.js requires the Arguments object rather than a plain array
      // eslint-disable-next-line prefer-rest-params
      window.dataLayer?.push(arguments);
    };
  }

  if (!document.querySelector(`script[src*="googletagmanager.com/gtag/js?id=${trackingId}"]`)) {
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${trackingId}`;
    document.head.appendChild(script);
  }

  window.gtag('js', new Date());
  window.gtag('config', trackingId, { send_page_view: false });
}

export function trackEvent(
  eventName: string,
  params?: Record<string, string | number | boolean>,
) {
  if (!isAnalyticsEnabled() || !TRACKING_ID) return;
  ensureGtagInitialized(TRACKING_ID);
  window.gtag?.('event', eventName, params);
}

export function trackPageView(
  pathname: string,
  search: string,
  extraParams: Record<string, string | number | boolean> = {},
) {
  if (!isAnalyticsEnabled() || !TRACKING_ID) return;
  ensureGtagInitialized(TRACKING_ID);
  window.gtag?.('event', 'page_view', {
    page_path: `${pathname}${search}`,
    page_location: window.location.href,
    page_title: document.title,
    ...extraParams,
  });
}
