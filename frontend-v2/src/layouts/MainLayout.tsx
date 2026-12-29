import { useEffect, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import Navigation from '../components/Navigation';
import SideBar from '../components/SideBar';

interface MainLayoutProps {
  children?: ReactNode;
  fullPage?: boolean;
  title?: string | null;
  description?: string;
}

export default function MainLayout({
  children,
  fullPage = false,
  title = null,
  description = "Ian Randman's personal website.",
}: MainLayoutProps) {
  const { pathname, state } = useLocation();

  useEffect(() => {
    if (!(state as { preserveScroll?: boolean } | null)?.preserveScroll) {
      window.scrollTo(0, 0);
    }
  }, [pathname, state]);

  useEffect(() => {
    const canonicalLink = document.querySelector('link[rel="canonical"]');
    if (canonicalLink) {
      canonicalLink.setAttribute('href', `https://www.ianrandman.com${pathname}`);
    }
  }, [pathname]);

  const pageTitle = title ? `${title} | Ian Randman` : 'Ian Randman';
  const isNonProdHost =
    typeof window !== 'undefined' && window.location.hostname !== 'www.ianrandman.com';

  return (
    <>
      <title>{pageTitle}</title>
      <meta name="description" content={description} />
      {isNonProdHost ? <meta name="robots" content="noindex, nofollow" /> : null}
      <div id="wrapper">
        <Navigation />
        <div id="main">{children}</div>
        {fullPage ? null : <SideBar />}
      </div>
    </>
  );
}
