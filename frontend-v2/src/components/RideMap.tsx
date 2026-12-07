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
import { defaults, PinchRotate } from 'ol/interaction';
import { isIOS } from '../lib/config';
import {
  createBikeOverlayControl,
  createFullscreenControl,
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
  children,
}: RideMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<Map | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const isSatelliteRef = useRef(false);
  const bikeOverlayRef = useRef(false);
  const photosVisibleRef = useRef(true);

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

    const map = new Map({
      layers: [backgroundLayer, routeLayer],
      view: new View({
        center: [0, 0],
        zoom: 2,
        enableRotation: false,
        smoothResolutionConstraint: false,
      }),
      controls,
      interactions: defaults().extend([new DblClickDragZoom()]),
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
    const preventPagePinchZoom = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        e.preventDefault();
      }
    };
    containerEl?.addEventListener('touchmove', preventPagePinchZoom, { passive: false });

    return () => {
      containerEl?.removeEventListener('touchmove', preventPagePinchZoom);
      cleanup?.();
      map.setTarget(undefined);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kmlUrl]);

  return (
    <div
      id="map"
      ref={containerRef}
      className={isFullscreen ? 'divFixedClass relative' : 'relative'}
      style={{
        width: '100%',
        height: isFullscreen ? '100vh' : '70vh',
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

      {loading && (
        <div
          className="absolute inset-0 z-[1001] flex flex-col items-center justify-center gap-2 bg-black/45 backdrop-blur-[1px] text-white"
          aria-live="polite"
        >
          <Loader2 size={28} className="animate-spin" />
          <span className="text-sm font-medium tracking-wide">{loadingLabel}</span>
        </div>
      )}

      {children}
    </div>
  );
}
