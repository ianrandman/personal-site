import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Map from 'ol/Map';
import View from 'ol/View';
import TileLayer from 'ol/layer/Tile';
import { FullScreen, Zoom } from 'ol/control';
import { Vector as SourceVector, XYZ } from 'ol/source';
import { KML, Polyline } from 'ol/format';
import VectorLayer from 'ol/layer/Vector';
import VectorSource from 'ol/source/Vector';
import VectorImageLayer from 'ol/layer/VectorImage';
import { Feature } from 'ol';
import { Point } from 'ol/geom';
import { fromLonLat } from 'ol/proj';
import { Fill, Icon, Stroke, Style, Text } from 'ol/style';
import { defaults, PinchRotate } from 'ol/interaction';
import { extend, type Extent } from 'ol/extent';

import MainLayout from '../layouts/MainLayout';
import type { Ride } from '../data/rides';
import { assetUrl, BACKEND_API_BASE_URL, fetchBackend, isIOS } from '../lib/config';
import {
  createBikeOverlayControl,
  createFullscreenControl,
  createSatelliteControl,
} from '../lib/controls';
import DblClickDragZoom from '../lib/DblClickDragZoom';

interface ActivitySummary {
  id: number;
  name: string;
  distance: number;
  total_elevation_gain: number;
  moving_time: string;
  elapsed_time: string;
  start_date: number;
  end_latlng: string;
  summary_polyline: string;
}

interface LocationOutput {
  recorded_time: number;
  lon: number;
  lat: number;
  url?: string;
  is_google?: boolean | null;
}

function getTimedelta(recordedTime: number): [number, number, number] {
  let msec = Date.now() - recordedTime;
  const hh = Math.floor(msec / 1000 / 60 / 60);
  msec -= hh * 1000 * 60 * 60;
  const mm = Math.floor(msec / 1000 / 60);
  msec -= mm * 1000 * 60;
  const ss = Math.floor(msec / 1000);
  return [hh, mm, ss];
}

async function getKMLStartCoordinates(
  kmlFilename: string,
): Promise<[[number, number], [number, number]] | null> {
  try {
    const response = await fetchBackend(`/static/kmls/${kmlFilename}`);
    if (!response.ok) return null;
    const kmlData = await response.text();
    const parser = new DOMParser();
    const kmlDocument = parser.parseFromString(kmlData, 'text/xml');
    const placemark = kmlDocument.querySelector('Placemark');
    const coordinatesEl = placemark?.querySelector('coordinates');
    if (!coordinatesEl?.textContent) return null;

    const raw = coordinatesEl.textContent;
    let coords = raw.split('\n');
    if (coords.length === 1) {
      coords = raw.split(' ');
    }
    coords = coords.map((e) => e.trim()).filter(Boolean);
    if (coords.length < 2) return null;

    const parseCoord = (s: string): [number, number] => {
      const [lon, lat] = s.split(',').slice(0, 2).map(Number);
      return [lon, lat];
    };

    const start = parseCoord(coords[0]);
    let end = parseCoord(coords[coords.length - 1]);
    if (start[0] === end[0] && start[1] === end[1] && coords.length >= 10) {
      end = parseCoord(coords[coords.length - 10]);
    }
    return [start, end];
  } catch {
    return null;
  }
}

export default function RouteMapPage({ ride }: { ride: Ride }) {
  const navigate = useNavigate();
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<Map | null>(null);
  const isSatelliteRef = useRef(false);
  const bikeOverlayRef = useRef(false);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [totalDistance, setTotalDistance] = useState(0);
  const [totalElevationGain, setTotalElevationGain] = useState(0);
  const [totalMovingTime, setTotalMovingTime] = useState(Infinity);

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
        url: `${BACKEND_API_BASE_URL}/static/kmls/${ride.codename}.kml`,
        format: new KML({ extractStyles: false }),
      }),
      style: new Style({
        stroke: new Stroke({ width: 3, color: 'red', lineDash: [5, 5] }),
      }),
    });

    const currentLocationLayer = new VectorLayer({
      source: new SourceVector({
        features: [
          new Feature({ geometry: new Point(fromLonLat([-81.797505, 24.546543])) }),
        ],
      }),
      zIndex: 999,
    });

    const iconStyle = new Style({
      image: new Icon({
        src: assetUrl('/images/profile_pin.png'),
        scale: 0.4,
      }),
    });

    const campingIconStyle = new Style({
      image: new Icon({
        src: 'https://cdn1.iconfinder.com/data/icons/set-4/76/tent-512.png',
        scale: 0.1,
      }),
    });

    const startLayer = new VectorLayer({
      source: new SourceVector({
        features: [new Feature({ geometry: new Point(fromLonLat([0, 0])) })],
      }),
      style: new Style({
        image: new Icon({
          src: 'https://img.icons8.com/emoji/344/green-circle-emoji.png',
          scale: 0.08,
        }),
      }),
      zIndex: 3,
      opacity: 0,
    });

    const endLayer = new VectorLayer({
      source: new SourceVector({
        features: [new Feature({ geometry: new Point(fromLonLat([0, 0])) })],
      }),
      style: new Style({
        image: new Icon({
          src: 'https://img.icons8.com/emoji/344/red-circle-emoji.png',
          scale: 0.08,
        }),
      }),
      zIndex: 3,
      opacity: 0,
    });

    const riddenRouteVector = new VectorLayer({
      source: new VectorSource<Feature>({ features: [] }),
      style: new Style({ stroke: new Stroke({ width: 4, color: 'blue' }) }),
      zIndex: 1,
    });
    riddenRouteVector.set('name', 'riddenRouteVector');

    const endPointVector = new VectorLayer({
      source: new VectorSource<Feature>({ features: [] }),
      style: campingIconStyle,
      zIndex: 2,
    });

    const toggleSatellite = () => {
      isSatelliteRef.current = !isSatelliteRef.current;
      backgroundLayer.setSource(isSatelliteRef.current ? satelliteSource : osmSource);
    };

    const toggleBikeOverlay = () => {
      bikeOverlayRef.current = !bikeOverlayRef.current;
      if (bikeOverlayRef.current) {
        osmSource.setUrl('https://mt0.google.com/vt/lyrs=m,bike&hl=en&x={x}&y={y}&z={z}&s=Ga');
        satelliteSource.setUrl(
          'https://mt0.google.com/vt/lyrs=y,bike&hl=en&x={x}&y={y}&z={z}&s=Ga',
        );
      } else {
        osmSource.setUrl('https://mt0.google.com/vt/lyrs=m&hl=en&x={x}&y={y}&z={z}&s=Ga');
        satelliteSource.setUrl('https://mt0.google.com/vt/lyrs=y&hl=en&x={x}&y={y}&z={z}&s=Ga');
      }
    };

    const toggleFullscreen = () => {
      setIsFullscreen((prev) => !prev);
      setTimeout(() => mapRef.current?.updateSize(), 0);
    };

    const map = new Map({
      layers: [
        backgroundLayer,
        routeLayer,
        currentLocationLayer,
        startLayer,
        endLayer,
        riddenRouteVector,
        endPointVector,
      ],
      view: new View({
        center: [0, 0],
        zoom: 2,
        enableRotation: false,
        smoothResolutionConstraint: false,
      }),
      controls: [
        new Zoom(),
        createSatelliteControl(toggleSatellite),
        createBikeOverlayControl(toggleBikeOverlay),
        isIOS() ? createFullscreenControl(toggleFullscreen) : new FullScreen(),
      ],
      interactions: defaults().extend([new DblClickDragZoom()]),
    });

    const pinchRotate = map
      .getInteractions()
      .getArray()
      .find((i) => i instanceof PinchRotate);
    pinchRotate?.setActive(false);

    map.on('click', (e) => {
      map.forEachFeatureAtPixel(e.pixel, (feature) => {
        if (feature.get('activity') === undefined) return;
        navigate(`/rides/${ride.codename}/blog`, {
          state: { activity_num: feature.get('activity_num') },
        });
      });
    });

    map.on('pointermove', (e) => {
      riddenRouteVector
        .getSource()
        ?.getFeatures()
        .forEach((f) => f.setStyle(undefined));

      let foundOne = false;
      map.forEachFeatureAtPixel(e.pixel, (feature) => {
        if (!(feature instanceof Feature) || feature.get('activity') === undefined || foundOne) {
          return;
        }
        foundOne = true;
        feature.setStyle(
          new Style({
            stroke: new Stroke({ width: 8, color: 'blue' }),
          }),
        );
      });
    });

    map.on('postrender', () => {
      const zoom = map.getView().getZoom() ?? 2;
      campingIconStyle.getImage()?.setScale(Math.min(0.1, (zoom / 20) ** 2.5));
    });

    if (mapContainerRef.current) {
      map.setTarget(mapContainerRef.current);
    }
    mapRef.current = map;

    let cancelled = false;
    let loadedActivities: ActivitySummary[] | null = null;

    getKMLStartCoordinates(`${ride.codename}.kml`).then((startEnd) => {
      if (cancelled || !startEnd) return;
      startLayer.getSource()?.getFeatures()[0]?.setGeometry(new Point(fromLonLat(startEnd[0])));
      startLayer.setOpacity(1);
      endLayer.getSource()?.getFeatures()[0]?.setGeometry(new Point(fromLonLat(startEnd[1])));
      endLayer.setOpacity(1);
    });

    const updateLocation = (
      jsonOutput: LocationOutput | null,
      refreshingLocation: boolean,
      activitiesArg?: ActivitySummary[],
    ) => {
      const acts = activitiesArg || loadedActivities;
      let loc = jsonOutput;

      if (loc === null) {
        if (acts && acts.length > 0) {
          const endActivity = acts[acts.length - 1];
          const [hours, minutes, seconds] = endActivity.elapsed_time.split(':').map(Number);
          const elapsedSeconds = hours * 3600 + minutes * 60 + seconds;
          const endDate = endActivity.start_date + elapsedSeconds;
          const [lat, lon] = JSON.parse(endActivity.end_latlng) as [number, number];
          loc = { recorded_time: endDate * 1000, lon, lat };
        } else {
          if (currentLocationLayer.getSource()?.getFeatures()[0]?.getStyle() !== null) return;
          getKMLStartCoordinates(`${ride.codename}.kml`).then((startEnd) => {
            if (cancelled || !startEnd) return;
            updateLocation(
              { recorded_time: Date.now(), lon: startEnd[0][0], lat: startEnd[0][1] },
              false,
            );
          });
          return;
        }
      }

      const refreshingStr = refreshingLocation ? '\nAttempting to refresh location...' : '';
      const [hh, mm, ss] = getTimedelta(loc.recorded_time);
      iconStyle.setText(
        new Text({
          backgroundFill: new Fill({ color: 'white' }),
          offsetY: -70,
          text: `${hh}h, ${mm}m, ${ss}s ago${refreshingStr}`,
        }),
      );

      const pointFeature = new Feature({
        geometry: new Point(fromLonLat([loc.lon, loc.lat])),
      });
      pointFeature.setStyle(iconStyle);
      currentLocationLayer.getSource()?.clear();
      currentLocationLayer.getSource()?.addFeature(pointFeature);

      fetchBackend(`/rides?ride_codename=${ride.codename}`)
        .then((r) => r.json())
        .then((rideJson) => {
          if (cancelled) return;
          if (rideJson?.is_current && loc) {
            map.setView(
              new View({
                center: fromLonLat([loc.lon, loc.lat]),
                zoom: 10,
                enableRotation: false,
              }),
            );
          }
        })
        .catch(() => {});
    };

    const putRiddenRoute = (activities: ActivitySummary[]) => {
      if (activities.length === 0) {
        const kmlExtent = routeLayer.getSource()?.getExtent();
        if (kmlExtent && kmlExtent.every(Number.isFinite)) {
          map.getView().fit(kmlExtent);
          const z = map.getView().getZoom();
          if (z !== undefined) map.getView().setZoom(z - 0.5);
        }
        return;
      }

      let extent: Extent | null = null;
      const riddenFeatures: Feature[] = [];
      const endPointFeatures: Feature[] = [];

      activities.forEach((activity, index) => {
        const geom = new Polyline({ factor: 1e5 }).readGeometry(activity.summary_polyline, {
          dataProjection: 'EPSG:4326',
          featureProjection: 'EPSG:3857',
        });
        const feature = new Feature({
          type: 'route',
          geometry: geom,
          activity,
          activity_num: index,
        });

        if (extent) {
          extend(extent, geom.getExtent());
        } else {
          extent = [...geom.getExtent()];
        }

        if (activity.name.startsWith('Day ')) {
          const [lat, lon] = JSON.parse(activity.end_latlng) as [number, number];
          endPointFeatures.push(new Feature({ geometry: new Point(fromLonLat([lon, lat])) }));
        }
        riddenFeatures.push(feature);
      });

      riddenRouteVector.getSource()?.addFeatures(riddenFeatures);
      endPointVector.getSource()?.addFeatures(endPointFeatures);

      if (extent) {
        map.getView().fit(extent);
        const z = map.getView().getZoom();
        if (z !== undefined) map.getView().setZoom(z - 0.5);
      }
    };

    routeLayer.getSource()?.on('addfeature', () => {
      if (loadedActivities) putRiddenRoute(loadedActivities);
    });

    fetchBackend(`/location?do_refresh=False&ride_codename=${ride.codename}`)
      .then((r) => r.json())
      .then((jsonOutput) => {
        if (cancelled || !jsonOutput) return;
        updateLocation(jsonOutput, true);
        fetchBackend(`/location?do_refresh=True&ride_codename=${ride.codename}`)
          .then((r) => (r.status === 200 ? r.json() : null))
          .then((refreshed) => {
            if (cancelled) return;
            updateLocation(refreshed ?? jsonOutput, false);
          })
          .catch(() => {});
      })
      .catch(() => {});

    fetchBackend(
      `/strava?get_all=True&get_summary_polyline=True&ride_codename=${ride.codename}`,
    )
      .then((r) => r.json())
      .then((activities: ActivitySummary[]) => {
        if (cancelled) return;
        loadedActivities = activities;
        setTotalDistance(
          activities.reduce((acc, a) => (a.name.includes('Hike') ? acc : acc + a.distance), 0),
        );
        setTotalElevationGain(
          activities.reduce(
            (acc, a) => (a.name.includes('Hike') ? acc : acc + a.total_elevation_gain),
            0,
          ),
        );
        setTotalMovingTime(
          activities.reduce((acc, a) => {
            if (a.name.includes('Hike')) return acc;
            const secs = a.moving_time.split(':').reduce((s, t) => 60 * s + +t, 0);
            return acc + secs;
          }, 0),
        );
        updateLocation(null, false, activities);
        putRiddenRoute(activities);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      map.setTarget(undefined);
    };
  }, [ride.codename, navigate]);

  const miles = parseFloat((totalDistance / 1609.344).toFixed(1)).toLocaleString();
  const elevFt = parseFloat((totalElevationGain * 3.28084).toFixed(0)).toLocaleString();
  const avgMph = totalDistance
    ? parseFloat((((totalDistance / 1609.344) * 3600) / totalMovingTime).toFixed(1)).toLocaleString()
    : '0.0';

  return (
    <MainLayout title={`Route Map | ${ride.title}`}>
      <article className="post" id="routeMap">
        <header style={{ flexDirection: 'column', paddingTop: '0.75em' }}>
          <div className="rides-back-link">
            <Link to="/rides">&#x25C0; Rides</Link>
          </div>
          <div className="title rides-back-title" style={{ paddingBottom: 0 }}>
            <div>
              <Link to={`/rides/${ride.codename}/route-map`}>
                <p data-testid="heading">Route Map</p>
                <h2 style={{ textTransform: 'unset' }}>{ride.title}</h2>
              </Link>
            </div>
          </div>
        </header>

        <p>
          Rode {miles}mi | Total Elevation Gain: {elevFt}ft | Average Speed: {avgMph}mph
        </p>

        <div className="flex flex-wrap gap-2 mb-3">
          {ride.codename === 'florida-to-alaska' && (
            <Link to="/fundraiser" className="button">
              <span style={{ color: '#FF0000' }}>fundraiser</span>
            </Link>
          )}
          <Link to={`/rides/${ride.codename}/blog`} className="button">
            Trip Blog
          </Link>
        </div>

        <div className="mb-3">
          <div className="planned-line" /> Planned Route
          <br />
          <div className="ridden-line" /> Ridden Route (click on a section to go to the blog for
          that day)
        </div>

        <div
          id="map"
          ref={mapContainerRef}
          className={isFullscreen ? 'divFixedClass' : ''}
          style={{
            width: '100%',
            height: isFullscreen ? '100vh' : '70vh',
          }}
        />
      </article>
    </MainLayout>
  );
}
