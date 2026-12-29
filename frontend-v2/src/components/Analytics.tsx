import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { rides } from '../data/rides';

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

const TRACKING_ID = import.meta.env.VITE_GA_TRACKING_ID as string | undefined;
const ALLOWED_HOSTS = new Set(['www.ianrandman.com']);
const RIDE_ROOT_REDIRECTS = new Set(rides.map((r) => `/rides/${r.codename}`));

let initialized = false;

function isAnalyticsEnabled(): boolean {
  return (
    typeof window !== 'undefined' &&
    import.meta.env.PROD &&
    Boolean(TRACKING_ID) &&
    ALLOWED_HOSTS.has(window.location.hostname)
  );
}

function isExcludedPath(pathname: string): boolean {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  if (normalized === '/admin' || normalized.startsWith('/admin/')) return true;
  if (normalized === '/routeMap') return true;
  if (normalized === '/blog' || normalized.startsWith('/blog/')) return true;
  return RIDE_ROOT_REDIRECTS.has(normalized);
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

export default function Analytics() {
  const { pathname, search } = useLocation();

  useEffect(() => {
    if (!isAnalyticsEnabled() || !TRACKING_ID || isExcludedPath(pathname)) return undefined;
    ensureGtagInitialized(TRACKING_ID);

    // Defer slightly so React.lazy routes and MainLayout's <title> finish rendering
    // before reading document.title (and transient redirects cancel before sending).
    const timer = window.setTimeout(() => {
      window.gtag?.('event', 'page_view', {
        page_path: `${pathname}${search}`,
        page_location: window.location.href,
        page_title: document.title,
      });
    }, 150);

    return () => window.clearTimeout(timer);
  }, [pathname, search]);

  return null;
}
