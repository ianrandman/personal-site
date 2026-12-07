import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import Map from 'ol/Map';
import View from 'ol/View';
import TileLayer from 'ol/layer/Tile';
import { FullScreen, Zoom } from 'ol/control';
import { XYZ } from 'ol/source';
import { KML } from 'ol/format';
import VectorSource from 'ol/source/Vector';
import VectorImageLayer from 'ol/layer/VectorImage';
import { Stroke, Style } from 'ol/style';
import Kinetic from 'ol/Kinetic';
import { defaults, DragPan, PinchRotate } from 'ol/interaction';
import { platformModifierKeyOnly } from 'ol/events/condition';
import { isIOS } from '../lib/config';
import {
  createBikeOverlayControl,
  createFullscreenControl,
  createGestureToggleControl,
  createPhotosControl,
  createSatelliteControl,
} from '../lib/controls';
import DblClickDragZoom from '../lib/DblClickDragZoom';

export interface RideMapContext {
  map: Map;
  routeLayer: VectorImageLayer<VectorSource>;
  backgroundLayer: TileLayer<XYZ>;
}

interface RideMapProps {
  kmlUrl: string;
  showPhotosToggle?: boolean;
  onTogglePhotos?: (visible: boolean) => void;
  onMapReady: (ctx: RideMapContext) => (() => void) | void;
  hoverLabel?: string | null;
  loading?: boolean;
  loadingLabel?: string;
  hideWhileLoading?: boolean;
  children?: ReactNode;
}

export default function RideMap({
  kmlUrl,
  showPhotosToggle = false,
  onTogglePhotos,
  onMapReady,
  hoverLabel = null,
  loading = false,
  loadingLabel = 'Loading map...',
  hideWhileLoading = false,
  children,
}: RideMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<Map | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showGestureHint, setShowGestureHint] = useState(false);
  const [cooperativeGestures, setCooperativeGestures] = useState(() => {
    try {
      return localStorage.getItem('map_cooperative_gestures') !== 'false';
    } catch {
      return true;
    }
  });

  const isFullscreenRef = useRef(false);
  const cooperativeRef = useRef(cooperativeGestures);
  const hintTimerRef = useRef<number | null>(null);
  const isSatelliteRef = useRef(false);
  const bikeOverlayRef = useRef(false);
  const photosVisibleRef = useRef(true);

  useEffect(() => {
    isFullscreenRef.current = isFullscreen;
  }, [isFullscreen]);

  useEffect(() => {
    cooperativeRef.current = cooperativeGestures;
  }, [cooperativeGestures]);

  useEffect(() => {
    const osmSource = new XYZ({
      url: 'https://mt0.google.com/vt/lyrs=m&hl=en&x={x}&y={y}&z={z}&s=Ga',
      maxZoom: 22,
    });
    const satelliteSource = new XYZ({
      url: 'https://mt0.google.com/vt/lyrs=y&hl=en&x={x}&y={y}&z={z}&s=Ga',
      maxZoom: 19,
    });

    const backgroundLayer = new TileLayer({ source: osmSource, zIndex: 0 });
    const routeLayer = new VectorImageLayer({
      source: new VectorSource({
        url: kmlUrl,
        format: new KML({ extractStyles: false }),
      }),
      style: new Style({
        stroke: new Stroke({ width: 3, color: 'red', lineDash: [5, 5] }),
      }),
    });

    const satelliteCtrl = createSatelliteControl(() => {
      isSatelliteRef.current = !isSatelliteRef.current;
      backgroundLayer.setSource(isSatelliteRef.current ? satelliteSource : osmSource);
      return isSatelliteRef.current;
    });

    const bikeCtrl = createBikeOverlayControl(() => {
      bikeOverlayRef.current = !bikeOverlayRef.current;
      const suffix = bikeOverlayRef.current ? ',bike' : '';
      osmSource.setUrl(`https://mt0.google.com/vt/lyrs=m${suffix}&hl=en&x={x}&y={y}&z={z}&s=Ga`);
      satelliteSource.setUrl(
        `https://mt0.google.com/vt/lyrs=y${suffix}&hl=en&x={x}&y={y}&z={z}&s=Ga`,
      );
      return bikeOverlayRef.current;
    });

    const controls = [
      new Zoom(),
      satelliteCtrl,
      bikeCtrl,
      isIOS()
        ? createFullscreenControl(() => {
            setIsFullscreen((prev) => !prev);
            setTimeout(() => mapRef.current?.updateSize(), 0);
          })
        : new FullScreen(),
    ];

    if (showPhotosToggle) {
      const photosCtrl = createPhotosControl(() => {
        photosVisibleRef.current = !photosVisibleRef.current;
        onTogglePhotos?.(photosVisibleRef.current);
        return !photosVisibleRef.current;
      });
      controls.push(photosCtrl);
    }

    const gestureCtrl = createGestureToggleControl(() => {
      const next = !cooperativeRef.current;
      cooperativeRef.current = next;
      setCooperativeGestures(next);
      setShowGestureHint(false);
      try {
        localStorage.setItem('map_cooperative_gestures', String(next));
      } catch {
        // ignore storage errors
      }
      return !next; // highlighted when 1-finger free-pan mode is enabled
    }, !cooperativeRef.current);
    controls.push(gestureCtrl);

    const dragPan: DragPan = new DragPan({
      kinetic: new Kinetic(-0.003, 0.03, 100),
      condition(mapBrowserEvent): boolean {
        if (
          !cooperativeRef.current ||
          isFullscreenRef.current ||
          document.fullscreenElement
        ) {
          return true;
        }
        const orig = mapBrowserEvent.originalEvent as PointerEvent | undefined;
        if (orig && orig.pointerType !== 'touch') return true;
        return dragPan.getPointerCount() === 2 || platformModifierKeyOnly(mapBrowserEvent);
      },
    });
    const dblClickDragZoom = new DblClickDragZoom();

    const map = new Map({
      layers: [backgroundLayer, routeLayer],
      view: new View({
        center: [0, 0],
        zoom: 2,
        enableRotation: false,
        smoothResolutionConstraint: false,
      }),
      controls,
      interactions: defaults({ dragPan: false, doubleClickZoom: false }).extend([
        dragPan,
        dblClickDragZoom,
      ]),
    });

    const pinchRotate = map
      .getInteractions()
      .getArray()
      .find((i) => i instanceof PinchRotate);
    pinchRotate?.setActive(false);

    if (containerRef.current) {
      map.setTarget(containerRef.current);
    }
    mapRef.current = map;

    const cleanup = onMapReady({ map, routeLayer, backgroundLayer });

    const containerEl = containerRef.current;
    let touchStartPos: { x: number; y: number } | null = null;
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 1) {
        touchStartPos = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      } else {
        touchStartPos = null;
        setShowGestureHint(false);
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      if (dblClickDragZoom.isGestureActive()) {
        e.preventDefault();
        touchStartPos = null;
        setShowGestureHint(false);
        return;
      }
      if (e.touches.length >= 2) {
        e.preventDefault();
        setShowGestureHint(false);
        return;
      }
      if (
        e.touches.length === 1 &&
        touchStartPos &&
        cooperativeRef.current &&
        !isFullscreenRef.current &&
        !document.fullscreenElement
      ) {
        const dx = Math.abs(e.touches[0].clientX - touchStartPos.x);
        const dy = Math.abs(e.touches[0].clientY - touchStartPos.y);
        if (dx > 12 || dy > 12) {
          touchStartPos = null;
          setShowGestureHint(true);
          if (hintTimerRef.current) window.clearTimeout(hintTimerRef.current);
          hintTimerRef.current = window.setTimeout(() => setShowGestureHint(false), 1400);
        }
      }
    };
    containerEl?.addEventListener('touchstart', onTouchStart, { passive: true });
    containerEl?.addEventListener('touchmove', onTouchMove, { passive: false });

    return () => {
      containerEl?.removeEventListener('touchstart', onTouchStart);
      containerEl?.removeEventListener('touchmove', onTouchMove);
      if (hintTimerRef.current) window.clearTimeout(hintTimerRef.current);
      cleanup?.();
      map.setTarget(undefined);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kmlUrl]);

  const mapClasses = [
    'relative',
    isFullscreen ? 'divFixedClass' : '',
    !cooperativeGestures ? 'free-pan' : '',
    showPhotosToggle ? 'has-photos-toggle' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className="relative w-full"
      style={{
        height: isFullscreen ? '100vh' : '70vh',
        touchAction: isFullscreen || !cooperativeGestures ? 'none' : 'pan-y',
      }}
    >
      <div
        id="map"
        ref={containerRef}
        className={mapClasses}
        style={{
          width: '100%',
          height: '100%',
          opacity: hideWhileLoading && loading ? 0 : 1,
          transition: 'opacity 180ms ease',
        }}
      >
        {hoverLabel && !loading && (
          <div
            style={{
              position: 'absolute',
              top: 8,
              right: 8,
              zIndex: 1000,
              backgroundColor: 'rgba(255, 255, 255, 0.94)',
              color: '#3c3b3b',
              padding: '4px 10px',
              borderRadius: 4,
              fontSize: '0.8em',
              fontWeight: 600,
              boxShadow: '0 1px 4px rgba(0,0,0,0.25)',
              pointerEvents: 'none',
            }}
          >
            {hoverLabel}
          </div>
        )}

        {showGestureHint && !loading && (
          <div
            className="absolute inset-0 z-[1001] flex items-center justify-center bg-black/30 pointer-events-none transition-opacity duration-200"
            style={{ touchAction: 'none' }}
            aria-live="polite"
          >
            <span className="px-4 py-2 rounded-md bg-black/75 text-white text-sm font-medium shadow-lg">
              Use two fingers to move the map
            </span>
          </div>
        )}
      </div>

      {children}

      {loading && (
        <div
          className={`absolute inset-0 z-[1001] flex flex-col items-center justify-center gap-2 ${
            hideWhileLoading
              ? 'bg-[#fafafa] border border-black/10 text-[#646464]'
              : 'bg-black/45 backdrop-blur-[1px] text-white'
          }`}
          style={{ touchAction: 'none' }}
          aria-live="polite"
        >
          <Loader2 size={28} className="animate-spin" />
          <span className="text-sm font-medium tracking-wide">{loadingLabel}</span>
        </div>
      )}
    </div>
  );
}
