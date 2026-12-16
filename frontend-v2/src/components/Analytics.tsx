import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

const TRACKING_ID = import.meta.env.VITE_GA_TRACKING_ID as string | undefined;
const ENABLED = import.meta.env.PROD && Boolean(TRACKING_ID);

let initialized = false;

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

export default function Analytics() {
  const { pathname, search } = useLocation();

  useEffect(() => {
    if (!ENABLED || !TRACKING_ID) return;
    ensureGtagInitialized(TRACKING_ID);
    window.gtag?.('event', 'page_view', {
      page_path: `${pathname}${search}`,
      page_location: window.location.href,
    });
  }, [pathname, search]);

  return null;
}
