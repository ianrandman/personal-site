import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router-dom';
import Analytics from './components/Analytics';
import MainLayout from './layouts/MainLayout';
import { rides } from './data/rides';
import { BASE_URL } from './lib/config';

const HomePage = lazy(() => import('./pages/HomePage'));
const AboutPage = lazy(() => import('./pages/AboutPage'));
const RidesPage = lazy(() => import('./pages/RidesPage'));
const RouteMapPage = lazy(() => import('./pages/RouteMapPage'));
const BlogPage = lazy(() => import('./pages/BlogPage'));
const ResumePage = lazy(() => import('./pages/ResumePage'));
const PressPage = lazy(() => import('./pages/PressPage'));
const ContactPage = lazy(() => import('./pages/ContactPage'));
const FundraiserPage = lazy(() => import('./pages/FundraiserPage'));
const AdminPage = lazy(() => import('./pages/AdminPage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));

function LegacyBlogRedirect() {
  const { id } = useParams<{ id?: string }>();
  return (
    <Navigate
      to={id ? `/rides/florida-to-alaska/blog/${id}` : '/rides/florida-to-alaska/blog'}
      replace
    />
  );
}

export default function App() {
  const basename = BASE_URL.endsWith('/') && BASE_URL.length > 1 ? BASE_URL.slice(0, -1) : BASE_URL;

  return (
    <BrowserRouter basename={basename}>
      <Analytics />
      <Suspense fallback={<MainLayout />}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/rides" element={<RidesPage />} />
          {rides.map((ride) => (
            <Route
              key={`route-map-${ride.codename}`}
              path={`/rides/${ride.codename}/route-map`}
              element={<RouteMapPage ride={ride} />}
            />
          ))}
          {rides.map((ride) => (
            <Route
              key={`blog-id-${ride.codename}`}
              path={`/rides/${ride.codename}/blog/:id`}
              element={<BlogPage key={ride.codename} ride={ride} />}
            />
          ))}
          {rides.map((ride) => (
            <Route
              key={`blog-${ride.codename}`}
              path={`/rides/${ride.codename}/blog`}
              element={<BlogPage key={ride.codename} ride={ride} />}
            />
          ))}
          {rides.map((ride) => (
            <Route
              key={`ride-redirect-${ride.codename}`}
              path={`/rides/${ride.codename}`}
              element={<Navigate to={`/rides/${ride.codename}/blog`} replace />}
            />
          ))}
          <Route
            path="/routeMap"
            element={<Navigate to="/rides/florida-to-alaska/route-map" replace />}
          />
          <Route path="/blog/:id" element={<LegacyBlogRedirect />} />
          <Route path="/blog" element={<LegacyBlogRedirect />} />
          <Route path="/fundraiser" element={<FundraiserPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/resume" element={<ResumePage />} />
          <Route path="/press" element={<PressPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
