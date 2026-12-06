import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { extend } from 'ol/extent';
import { Polyline } from 'ol/format';
import VectorLayer from 'ol/layer/Vector';
import VectorSource from 'ol/source/Vector';
import { Vector as SourceVector } from 'ol/source';
import { Feature } from 'ol';
import { Point } from 'ol/geom';
import { fromLonLat } from 'ol/proj';
import { Icon, Stroke, Style } from 'ol/style';
import ReactMarkdown from 'react-markdown';
import { Map as MapIcon } from 'lucide-react';

import MainLayout from '../layouts/MainLayout';
import MediaGallery, { type MediaItem } from '../components/MediaGallery';
import RideMap, { type RideMapContext } from '../components/RideMap';
import NotFoundPage from './NotFoundPage';
import type { Ride } from '../data/rides';
import { BACKEND_API_BASE_URL, fetchBackend } from '../lib/config';

interface StravaMedia {
  order_num: number;
  is_video: boolean;
  video_url?: string;
  large_image_url: string;
  small_image_url: string;
  location: string;
}

interface StravaActivity {
  id: number;
  name: string;
  distance: number;
  start_date: number;
  description: string;
  start_latlng: string;
  end_latlng: string;
  polyline?: string;
  media?: StravaMedia[];
}

export default function BlogPage({ ride }: { ride: Ride }) {
  const { id } = useParams<{ id?: string }>();
  const location = useLocation();
  const navigate = useNavigate();

  const [activities, setActivities] = useState<StravaActivity[] | null>(null);
  const [activityNum, setActivityNum] = useState<number>(0);
  const [mediaItems, setMediaItems] = useState<MediaItem[] | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [stravaHeight, setStravaHeight] = useState<number | null>(null);

  const activitiesRef = useRef<StravaActivity[] | null>(null);
  const scrollStateRef = useRef<{ id: string; offset: number } | null>(null);
  const titleHeaderRef = useRef<HTMLElement | null>(null);
  const didInitialScrollRef = useRef(false);
  const stravaIframeRef = useRef<HTMLIFrameElement | null>(null);
  const displayPhotosRef = useRef(true);

  const mapLayersRef = useRef<{
    ctx: RideMapContext;
    currentRouteVector: VectorLayer<VectorSource>;
    startLayer: VectorLayer<SourceVector>;
    endLayer: VectorLayer<SourceVector>;
    photoLayers: VectorLayer<SourceVector>[];
  } | null>(null);

  const handleMapReady = useCallback((ctx: RideMapContext) => {
    const currentRouteVector = new VectorLayer({
      source: new VectorSource({ features: [] }),
      style: new Style({ stroke: new Stroke({ width: 4, color: 'blue' }) }),
      zIndex: 1,
    });
    const startLayer = new VectorLayer({
      source: new SourceVector({ features: [] }),
      style: new Style({
        image: new Icon({
          src: 'https://img.icons8.com/emoji/344/green-circle-emoji.png',
          scale: 0.08,
        }),
      }),
      zIndex: 3,
    });
    const endLayer = new VectorLayer({
      source: new SourceVector({ features: [] }),
      style: new Style({
        image: new Icon({
          src: 'https://img.icons8.com/emoji/344/red-circle-emoji.png',
          scale: 0.08,
        }),
      }),
      zIndex: 3,
    });

    ctx.map.addLayer(currentRouteVector);
    ctx.map.addLayer(startLayer);
    ctx.map.addLayer(endLayer);

    mapLayersRef.current = {
      ctx,
      currentRouteVector,
      startLayer,
      endLayer,
      photoLayers: [],
    };
  }, []);

  const applyActivityToView = useCallback((activity: StravaActivity) => {
    const sortedMedia = [...(activity.media || [])].sort((a, b) => a.order_num - b.order_num);
    setMediaItems(
      sortedMedia.map((m) => ({
        original: m.large_image_url,
        thumbnail: m.small_image_url,
        ...(m.is_video && m.video_url ? { embedUrl: m.video_url } : {}),
      })),
    );

    const frame = stravaIframeRef.current;
    if (frame) {
      setStravaHeight(null);
      const embedUrl = `https://strava-embeds.com/activity/${activity.id}`;
      try {
        frame.contentWindow?.location.replace(embedUrl);
      } catch {
        frame.src = embedUrl;
      }
    }

    const refs = mapLayersRef.current;
    if (!refs || !activity.polyline) return;

    const { ctx, currentRouteVector, startLayer, endLayer } = refs;
    refs.photoLayers.forEach((pl) => ctx.map.removeLayer(pl));
    refs.photoLayers = [];

    const startCoords = [...(JSON.parse(activity.start_latlng) as [number, number])].reverse();
    const endCoords = [...(JSON.parse(activity.end_latlng) as [number, number])].reverse();
    startLayer.setSource(
      new SourceVector({ features: [new Feature({ geometry: new Point(fromLonLat(startCoords)) })] }),
    );
    endLayer.setSource(
      new SourceVector({ features: [new Feature({ geometry: new Point(fromLonLat(endCoords)) })] }),
    );

    const riddenRoute = new Polyline({ factor: 1e5 }).readGeometry(activity.polyline, {
      dataProjection: 'EPSG:4326',
      featureProjection: 'EPSG:3857',
    });
    currentRouteVector.setSource(
      new VectorSource({ features: [new Feature({ type: 'route', geometry: riddenRoute })] }),
    );

    const extent = [...riddenRoute.getExtent()];
    sortedMedia.forEach((m) => {
      if (m.location === 'None' || m.location === '[0.0, 0.0]') return;
      const coords = [...(JSON.parse(m.location) as [number, number])].reverse();
      const photoLayer = new VectorLayer({
        source: new SourceVector({
          features: [new Feature({ geometry: new Point(fromLonLat(coords)) })],
        }),
        style: new Style({ image: new Icon({ src: m.small_image_url, scale: 0.5 }) }),
        zIndex: 2,
        visible: displayPhotosRef.current,
      });
      ctx.map.addLayer(photoLayer);
      const photoExtent = photoLayer.getSource()?.getExtent();
      if (photoExtent) extend(extent, photoExtent);
      refs.photoLayers.push(photoLayer);
    });

    ctx.map.getView().fit(extent);
    const z = ctx.map.getView().getZoom();
    if (z !== undefined) ctx.map.getView().setZoom(z - 0.5);
  }, []);

  const loadActivityDetails = useCallback(
    (index: number, list: StravaActivity[]) => {
      const target = list[index];
      if (!target) return;
      setActivityNum(index);
      if (target.media && target.polyline) {
        applyActivityToView(target);
        return;
      }
      setMediaItems(null);
      fetchBackend(`/strava?id=${target.id}&get_polyline=True&get_media=True`)
        .then((r) => r.json())
        .then((fullActivity: StravaActivity) => {
          list[index] = fullActivity;
          setActivities([...list]);
          applyActivityToView(fullActivity);
        })
        .catch(() => {});
    },
    [applyActivityToView],
  );

  const selectActivity = useCallback(
    (index: number, replace = false, preserveScroll = false) => {
      const list = activitiesRef.current;
      if (!list || !list[index]) return;
      navigate(`/rides/${ride.codename}/blog/${list[index].id}`, {
        replace,
        state: preserveScroll ? { preserveScroll: true } : undefined,
      });
      loadActivityDetails(index, list);
    },
    [navigate, ride.codename, loadActivityDetails],
  );

  useEffect(() => {
    let cancelled = false;

    fetchBackend(`/strava?get_all=True&ride_codename=${ride.codename}`)
      .then((r) => r.json())
      .then((list: StravaActivity[]) => {
        if (cancelled) return;
        activitiesRef.current = list;
        setActivities(list);
        if (list.length === 0) return;

        const stateNum = (location.state as { activity_num?: number } | null)?.activity_num;
        let initialIndex = list.length - 1;
        if (typeof stateNum === 'number' && list[stateNum]) {
          initialIndex = stateNum;
        } else if (id !== undefined) {
          const found = list.findIndex((a) => a.id === parseInt(id, 10));
          if (found === -1) {
            setNotFound(true);
            return;
          }
          initialIndex = found;
        }

        if (id === undefined) {
          navigate(`/rides/${ride.codename}/blog/${list[initialIndex].id}`, {
            replace: true,
            state: { preserveScroll: true },
          });
        }
        loadActivityDetails(initialIndex, list);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ride.codename]);

  useEffect(() => {
    const list = activitiesRef.current;
    if (!list || list.length === 0 || id === undefined) return;
    const idx = list.findIndex((a) => a.id === parseInt(id, 10));
    if (idx !== -1 && idx !== activityNum) {
      loadActivityDetails(idx, list);
    }
  }, [id, activityNum, loadActivityDetails]);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (!e.origin.includes('strava')) return;
      let data = e.data;
      if (typeof data === 'string') {
        try {
          data = JSON.parse(data);
        } catch {
          return;
        }
      }
      const h = typeof data?.height === 'number' ? data.height : Number(data?.height);
      if (Number.isFinite(h) && h > 300 && h < 2000) {
        setStravaHeight(h);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  // Scroll to put the ride title right below the fixed header on initial load from Rides
  useEffect(() => {
    if (didInitialScrollRef.current || scrollStateRef.current) return;
    if (!activities || activities.length === 0) return;
    const headerEl = titleHeaderRef.current;
    if (!headerEl) return;
    didInitialScrollRef.current = true;
    const navHeight = document.getElementById('header')?.offsetHeight ?? 56;
    const targetTop = headerEl.getBoundingClientRect().top + window.scrollY - navHeight;
    window.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
  }, [activities]);

  useLayoutEffect(() => {
    if (!scrollStateRef.current) return;
    const { id: btnId, offset } = scrollStateRef.current;
    const el = document.getElementById(btnId);
    if (el) {
      window.scrollTo(0, el.offsetTop - offset);
    }
    if (mediaItems !== null) {
      scrollStateRef.current = null;
    }
  }, [activityNum, mediaItems]);

  if (notFound) return <NotFoundPage />;

  const currentActivity = activities && activities.length > 0 ? activities[activityNum] : null;

  const renderPrevNextButtons = (btnId: string) => {
    if (activities && activities.length === 0) {
      if (btnId !== '1') return null;
      return (
        <Link to={`/rides/${ride.codename}/route-map`} style={{ borderBottom: 0 }}>
          <button
            type="button"
            id={btnId}
            className="legacy-btn"
            style={{ marginLeft: 0 }}
          >
            <MapIcon size={14} /> Route
          </button>
        </Link>
      );
    }

    const hasPrev = Boolean(activities && activityNum > 0);
    const hasNext = Boolean(activities && activityNum < activities.length - 1);

    const handleStep = (e: React.MouseEvent<HTMLAnchorElement>, nextIdx: number) => {
      e.preventDefault();
      const target = document.getElementById(btnId);
      if (target) {
        scrollStateRef.current = { id: btnId, offset: target.offsetTop - window.scrollY };
      }
      selectActivity(nextIdx, false, true);
    };

    return (
      <div>
        <a
          style={{ borderBottom: 0 }}
          href={
            hasPrev && activities
              ? `/v2/rides/${ride.codename}/blog/${activities[activityNum - 1].id}`
              : undefined
          }
          onClick={hasPrev ? (e) => handleStep(e, activityNum - 1) : undefined}
        >
          <button
            id={btnId}
            type="button"
            className="legacy-btn"
            style={{ marginLeft: 0 }}
            disabled={!hasPrev}
          >
            Previous
          </button>
        </a>
        <a
          style={{ borderBottom: 0 }}
          href={
            hasNext && activities
              ? `/v2/rides/${ride.codename}/blog/${activities[activityNum + 1].id}`
              : undefined
          }
          onClick={hasNext ? (e) => handleStep(e, activityNum + 1) : undefined}
        >
          <button id={btnId} type="button" className="legacy-btn" disabled={!hasNext}>
            Next
          </button>
        </a>
        <Link to={`/rides/${ride.codename}/route-map`} style={{ borderBottom: 0 }}>
          <button type="button" className="legacy-btn">
            <MapIcon size={14} /> {btnId !== '2' ? 'Route' : ''}
          </button>
        </Link>
      </div>
    );
  };

  return (
    <MainLayout
      title={
        currentActivity
          ? `${currentActivity.name} | Blog | ${ride.title}`
          : `Blog | ${ride.title}`
      }
    >
      <article className="post" id="blog">
        <header ref={titleHeaderRef} style={{ flexDirection: 'column', paddingTop: '0.75em' }}>
          <div className="rides-back-link">
            <Link to="/rides">&#x25C0; Rides</Link>
          </div>
          <div className="title rides-back-title" style={{ paddingBottom: 0 }}>
            <div>
              <Link to={`/rides/${ride.codename}/blog`}>
                <p data-testid="heading">Trip Blog</p>
                <h2 style={{ textTransform: 'unset' }}>{ride.title}</h2>
              </Link>
            </div>
          </div>
        </header>

        {!activities && <h3>Loading blog...</h3>}
        {activities && activities.length === 0 && (
          <h3>No blogs yet for this activity. Please come back later.</h3>
        )}

        {currentActivity && activities && (
          <>
            <h3 data-testid="heading">
              {currentActivity.name} ({(currentActivity.distance / 1609.344).toFixed(1)} miles)
            </h3>
            <h4>{new Date(currentActivity.start_date * 1000).toDateString()}</h4>

            <div className="dropdown mb-4">
              <select
                aria-label="Select activity day"
                onChange={(e) => selectActivity(parseInt(e.target.value, 10), false)}
                value={activityNum}
              >
                {Array.from(Array(activities.length).keys())
                  .reverse()
                  .map((idx) => (
                    <option key={activities[idx].id} value={idx}>
                      {activities[idx].name}
                    </option>
                  ))}
              </select>
            </div>

            {renderPrevNextButtons('0')}
            <hr />

            <div>
              {!mediaItems && <h3>Loading media...</h3>}
              {mediaItems && <MediaGallery key={currentActivity.id} items={mediaItems} />}
            </div>

            <div className="mt-4">
              <ReactMarkdown
                components={{
                  a: ({ href, children }) => (
                    <a href={href} target="_blank" rel="noreferrer">
                      {children}
                    </a>
                  ),
                }}
              >
                {currentActivity.description}
              </ReactMarkdown>
            </div>
            <hr />
          </>
        )}

        {renderPrevNextButtons('1')}

        {(!activities || activities.length > 0) && (
          <>
            <div className="my-4">
              <div className="planned-line" /> Planned Route
              <br />
              <div className="ridden-line" /> Current Activity Route
            </div>
            <RideMap
              kmlUrl={`${BACKEND_API_BASE_URL}/static/kmls/${ride.codename}.kml`}
              showPhotosToggle
              onTogglePhotos={(visible) => {
                displayPhotosRef.current = visible;
                mapLayersRef.current?.photoLayers.forEach((pl) => pl.setVisible(visible));
              }}
              onMapReady={handleMapReady}
            />
            <hr />
            <iframe
              ref={stravaIframeRef}
              id="strava-iframe"
              title="Strava Activity Embed"
              className="strava-iframe border-0"
              style={stravaHeight ? { height: `${stravaHeight}px` } : undefined}
            />
            {currentActivity && (
              <div className="mt-3">
                <a
                  target="_blank"
                  rel="noopener noreferrer"
                  className="button"
                  style={{ marginLeft: 0 }}
                  href={`https://www.strava.com/activities/${currentActivity.id}`}
                >
                  View on Strava
                </a>
              </div>
            )}
          </>
        )}

        {activities && activities.length > 0 && (
          <>
            <hr />
            <h3>Select a day to view:</h3>
            <div className="dropdown mb-4">
              <select
                aria-label="Select a day to view"
                onChange={(e) => selectActivity(parseInt(e.target.value, 10), false)}
                value={activityNum}
              >
                {Array.from(Array(activities.length).keys())
                  .reverse()
                  .map((idx) => (
                    <option key={activities[idx].id} value={idx}>
                      {activities[idx].name}
                    </option>
                  ))}
              </select>
            </div>
            {renderPrevNextButtons('2')}
          </>
        )}
      </article>
    </MainLayout>
  );
}
