import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Overlay from 'ol/Overlay';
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
import { ArrowDown, Loader2, Map as MapIcon, X } from 'lucide-react';

import MainLayout from '../layouts/MainLayout';
import MediaGallery, {
  type MediaGalleryHandle,
  type MediaItem,
} from '../components/MediaGallery';
import RideMap, { type RideMapContext } from '../components/RideMap';
import RideStatsBar from '../components/RideStatsBar';
import NotFoundPage from './NotFoundPage';
import type { Ride } from '../data/rides';
import { assetUrl, BACKEND_API_BASE_URL, fetchBackend } from '../lib/config';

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
  total_elevation_gain: number;
  moving_time: number | string;
  start_date: number;
  description: string;
  start_latlng: string;
  end_latlng: string;
  polyline?: string;
  media?: StravaMedia[];
}

interface MapMediaPin {
  mediaIndex: number;
  media: StravaMedia;
  coords3857: [number, number];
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
  const [isMapLoading, setIsMapLoading] = useState(true);
  const [mapPins, setMapPins] = useState<MapMediaPin[]>([]);
  const [selectedPinIdx, setSelectedPinIdx] = useState<number | null>(null);

  const activitiesRef = useRef<StravaActivity[] | null>(null);
  const scrollStateRef = useRef<{ id: string; offset: number } | null>(null);
  const stravaIframeRef = useRef<HTMLIFrameElement | null>(null);
  const mapGalleryRef = useRef<MediaGalleryHandle | null>(null);
  const mapSectionRef = useRef<HTMLDivElement | null>(null);
  const displayPhotosRef = useRef(true);
  const pendingPinClickTimerRef = useRef<number | null>(null);
  const suppressPinClickUntilRef = useRef(0);

  const mapLayersRef = useRef<{
    ctx: RideMapContext;
    currentRouteVector: VectorLayer<VectorSource>;
    startLayer: VectorLayer<SourceVector>;
    endLayer: VectorLayer<SourceVector>;
    photoOverlays: { overlay: Overlay; el: HTMLButtonElement }[];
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
      photoOverlays: [],
    };

    const targetEl = ctx.map.getTargetElement();
    const onMapPointerDown = () => {
      if (pendingPinClickTimerRef.current !== null) {
        window.clearTimeout(pendingPinClickTimerRef.current);
        pendingPinClickTimerRef.current = null;
        suppressPinClickUntilRef.current = performance.now() + 400;
      }
    };
    targetEl?.addEventListener('pointerdown', onMapPointerDown, { capture: true });

    return () => {
      targetEl?.removeEventListener('pointerdown', onMapPointerDown, { capture: true });
      if (pendingPinClickTimerRef.current !== null) {
        window.clearTimeout(pendingPinClickTimerRef.current);
        pendingPinClickTimerRef.current = null;
      }
    };
  }, []);

  const centerMapOnPin = useCallback((coords3857: [number, number]) => {
    const view = mapLayersRef.current?.ctx.map.getView();
    if (!view) return;
    const res = view.getResolution() ?? 1;
    const yOffsetMeters = window.innerWidth < 640 ? 115 * res : 0;
    view.animate({ center: [coords3857[0], coords3857[1] - yOffsetMeters], duration: 300 });
  }, []);

  const highlightPin = useCallback((pinIdx: number | null) => {
    setSelectedPinIdx(pinIdx);
    const refs = mapLayersRef.current;
    if (!refs) return;
    refs.photoOverlays.forEach(({ el }, idx) => {
      const active = idx === pinIdx;
      el.style.borderColor = active ? '#2e59ba' : '#ffffff';
      el.style.transform = active ? 'translate(-50%, -50%) scale(1.22)' : 'translate(-50%, -50%) scale(1)';
      el.style.zIndex = active ? '50' : '10';
      if (el.parentElement) {
        el.parentElement.style.zIndex = active ? '50' : '';
      }
    });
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
    refs.photoOverlays.forEach(({ overlay }) => ctx.map.removeOverlay(overlay));
    refs.photoOverlays = [];
    setSelectedPinIdx(null);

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
    const pins: MapMediaPin[] = [];

    sortedMedia.forEach((m, mediaIndex) => {
      if (m.location === 'None' || m.location === '[0.0, 0.0]') return;
      const coords = [...(JSON.parse(m.location) as [number, number])].reverse();
      const coords3857 = fromLonLat(coords) as [number, number];
      const pinIndex = pins.length;
      pins.push({ mediaIndex, media: m, coords3857 });

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.ariaLabel = `View ${m.is_video ? 'video' : 'photo'} ${pinIndex + 1} on map`;
      btn.style.cssText = [
        'width: 44px',
        'height: 44px',
        'padding: 0',
        'border: 2.5px solid #ffffff',
        'border-radius: 10px',
        'overflow: hidden',
        'background: #141416',
        'box-shadow: 0 3px 10px rgba(0, 0, 0, 0.38)',
        'cursor: pointer',
        'position: relative',
        'transform: translate(-50%, -50%) scale(1)',
        'transition: transform 0.16s ease, border-color 0.16s ease',
        `display: ${displayPhotosRef.current ? 'block' : 'none'}`,
      ].join(';');

      const img = document.createElement('img');
      img.src = m.small_image_url;
      img.alt = '';
      img.loading = 'lazy';
      img.style.cssText = 'width: 100%; height: 100%; object-fit: cover; display: block;';
      btn.appendChild(img);

      if (m.is_video) {
        const badge = document.createElement('span');
        badge.textContent = '▶';
        badge.style.cssText = [
          'position: absolute',
          'right: 2px',
          'bottom: 2px',
          'background: rgba(0, 0, 0, 0.72)',
          'color: #fff',
          'font-size: 9px',
          'line-height: 1',
          'padding: 2px 3px',
          'border-radius: 3px',
        ].join(';');
        btn.appendChild(badge);
      }

      let downPos: { x: number; y: number } | null = null;
      btn.addEventListener('pointerdown', (e) => {
        downPos = e.isPrimary ? { x: e.clientX, y: e.clientY } : null;
      });
      btn.addEventListener('click', (e) => {
        if (downPos) {
          const moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
          if (moved > 8) return;
        }
        e.stopPropagation();
        if (performance.now() < suppressPinClickUntilRef.current) {
          return;
        }
        if (pendingPinClickTimerRef.current !== null) {
          window.clearTimeout(pendingPinClickTimerRef.current);
          pendingPinClickTimerRef.current = null;
          return;
        }
        pendingPinClickTimerRef.current = window.setTimeout(() => {
          pendingPinClickTimerRef.current = null;
          highlightPin(pinIndex);
          mapGalleryRef.current?.goTo(pinIndex);
          centerMapOnPin(coords3857);
        }, 320);
      });

      const overlay = new Overlay({
        position: coords3857,
        element: btn,
        stopEvent: false,
      });
      ctx.map.addOverlay(overlay);
      refs.photoOverlays.push({ overlay, el: btn });
      extend(extent, [coords3857[0], coords3857[1], coords3857[0], coords3857[1]]);
    });

    setMapPins(pins);
    ctx.map.getView().fit(extent, { padding: [48, 48, 48, 48], maxZoom: 16 });
    setIsMapLoading(false);
  }, [highlightPin, centerMapOnPin]);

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
      setIsMapLoading(true);
      fetchBackend(`/strava?id=${target.id}&get_polyline=True&get_media=True`)
        .then((r) => r.json())
        .then((fullActivity: StravaActivity) => {
          list[index] = fullActivity;
          setActivities([...list]);
          applyActivityToView(fullActivity);
        })
        .catch(() => {
          setIsMapLoading(false);
        });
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
    },
    [navigate, ride.codename],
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
          navigate(`/rides/${ride.codename}/blog/${list[initialIndex].id}`, { replace: true });
        } else {
          loadActivityDetails(initialIndex, list);
        }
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
    if (idx !== -1) {
      loadActivityDetails(idx, list);
    }
  }, [id, loadActivityDetails]);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (!e.origin.includes('strava')) return;
      let data = e.data;
      if (typeof data === 'string') {
        if (data.startsWith('[iFrameSizer]')) {
          const h = Number(data.split(':')[1]);
          if (Number.isFinite(h) && h > 250 && h < 2000) {
            setStravaHeight(h);
          }
          return;
        }
        try {
          data = JSON.parse(data);
        } catch {
          return;
        }
      }
      const h = typeof data?.height === 'number' ? data.height : Number(data?.height);
      if (Number.isFinite(h) && h > 250 && h < 2000) {
        setStravaHeight(h);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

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
      <div className="blog-nav-buttons">
        <a
          style={{ borderBottom: 0 }}
          href={
            hasPrev && activities
              ? assetUrl(`/rides/${ride.codename}/blog/${activities[activityNum - 1].id}`)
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
              ? assetUrl(`/rides/${ride.codename}/blog/${activities[activityNum + 1].id}`)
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
        {btnId === '0' && (
          <button
            type="button"
            className="legacy-btn blog-scroll-map-btn"
            aria-label="Scroll to map"
            title="Scroll to map"
            onClick={() => {
              const el = mapSectionRef.current;
              if (!el) return;
              const navHeight = document.getElementById('header')?.offsetHeight ?? 56;
              const top = el.getBoundingClientRect().top + window.scrollY - navHeight - 8;
              window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
            }}
          >
            <ArrowDown size={13} strokeWidth={2.25} />
            <MapIcon size={14} />
          </button>
        )}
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
        <header style={{ flexDirection: 'column', paddingTop: '0.75em' }}>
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

        {!activities && (
          <div className="flex items-center gap-2.5 py-6 text-[#646464]">
            <Loader2 size={20} className="animate-spin" />
            <span className="text-base font-medium">Loading blog...</span>
          </div>
        )}
        {activities && activities.length === 0 && (
          <h3>No blogs yet for this activity. Please come back later.</h3>
        )}

        {currentActivity && activities && (
          <>
            <h3 data-testid="heading">{currentActivity.name}</h3>
            <h4>{new Date(currentActivity.start_date * 1000).toDateString()}</h4>

            <RideStatsBar
              distanceMeters={currentActivity.distance}
              elevationGainMeters={currentActivity.total_elevation_gain}
              movingTime={currentActivity.moving_time}
            />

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
              {!mediaItems && (
                <div className="flex items-center gap-2.5 py-6 text-[#646464]">
                  <Loader2 size={18} className="animate-spin" />
                  <span className="text-sm font-medium">Loading media...</span>
                </div>
              )}
              {mediaItems && (
                <MediaGallery key={currentActivity.id} items={mediaItems} />
              )}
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
            <div ref={mapSectionRef} className="my-4">
              <div className="planned-line" /> Planned Route
              <br />
              <div className="ridden-line" /> Current Activity Route
            </div>
            <RideMap
              kmlUrl={`${BACKEND_API_BASE_URL}/static/kmls/${ride.codename}.kml`}
              showPhotosToggle
              hideWhileLoading
              loading={isMapLoading}
              loadingLabel="Loading activity trace..."
              onTogglePhotos={(visible) => {
                displayPhotosRef.current = visible;
                mapLayersRef.current?.photoOverlays.forEach(({ el }) => {
                  el.style.display = visible ? 'block' : 'none';
                });
                if (!visible) highlightPin(null);
              }}
              onMapReady={handleMapReady}
            >
              {selectedPinIdx !== null && mapPins[selectedPinIdx] && (
                <div
                  className="absolute bottom-3 left-3 right-3 sm:left-auto sm:right-3 sm:w-80 z-[1002] bg-white/95 backdrop-blur-md rounded-lg shadow-xl border border-black/15"
                  onClick={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onTouchMove={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center justify-between px-3 py-1.5 border-b border-black/10">
                    <span className="text-[11px] font-bold text-[#3c3b3b] uppercase tracking-wider">
                      Map Media
                    </span>
                    <button
                      type="button"
                      aria-label="Close map media preview"
                      onClick={() => highlightPin(null)}
                      className="p-1 rounded-full bg-transparent text-[#646464] hover:text-black border-0 cursor-pointer"
                    >
                      <X size={15} />
                    </button>
                  </div>

                  <MediaGallery
                    ref={mapGalleryRef}
                    variant="map-card"
                    initialIndex={selectedPinIdx}
                    items={mapPins.map((pin) => ({
                      original: pin.media.large_image_url,
                      thumbnail: pin.media.small_image_url,
                      ...(pin.media.is_video && pin.media.video_url
                        ? { embedUrl: pin.media.video_url }
                        : {}),
                    }))}
                    onIndexChange={(nextPinIdx) => {
                      const targetPin = mapPins[nextPinIdx];
                      if (!targetPin) return;
                      highlightPin(nextPinIdx);
                      centerMapOnPin(targetPin.coords3857);
                    }}
                  />
                </div>
              )}
            </RideMap>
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
