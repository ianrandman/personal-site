import { useEffect, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import Navigation from '../components/Navigation';
import SideBar from '../components/SideBar';

interface MainLayoutProps {
  children?: ReactNode;
  fullPage?: boolean;
  title?: string | null;
  description?: string;
  scrollToTop?: boolean;
}

export default function MainLayout({
  children,
  fullPage = false,
  title = null,
  description = "Ian Randman's personal website.",
  scrollToTop = true,
}: MainLayoutProps) {
  const { pathname, state } = useLocation();

  useEffect(() => {
    if (scrollToTop && !(state as { preserveScroll?: boolean } | null)?.preserveScroll) {
      window.scrollTo(0, 0);
    }
  }, [pathname, state, scrollToTop]);

  useEffect(() => {
    const canonicalLink = document.querySelector('link[rel="canonical"]');
    if (canonicalLink) {
      canonicalLink.setAttribute('href', window.location.href);
    }
  }, [pathname]);

  const pageTitle = title ? `${title} | Ian Randman` : 'Ian Randman';

  return (
    <>
      <title>{pageTitle}</title>
      <meta name="description" content={description} />
      <div id="wrapper">
        <Navigation />
        <div id="main">{children}</div>
        {fullPage ? null : <SideBar />}
      </div>
    </>
  );
}
