import { useCallback, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Gauge, Mountain, Route as RouteIcon } from 'lucide-react';
import View from 'ol/View';
import { Polyline } from 'ol/format';
import VectorLayer from 'ol/layer/Vector';
import VectorSource from 'ol/source/Vector';
import { Vector as SourceVector } from 'ol/source';
import { Feature } from 'ol';
import { Point } from 'ol/geom';
import { fromLonLat } from 'ol/proj';
import { Fill, Icon, Stroke, Style, Text } from 'ol/style';
import { extend, type Extent } from 'ol/extent';

import MainLayout from '../layouts/MainLayout';
import RideMap, { type RideMapContext } from '../components/RideMap';
import type { Ride } from '../data/rides';
import { assetUrl, BACKEND_API_BASE_URL, fetchBackend } from '../lib/config';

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
}

function formatTimeAgo(recordedTime: number): string {
  const totalSeconds = Math.max(0, Math.floor((Date.now() - recordedTime) / 1000));
  if (totalSeconds < 60) return `${totalSeconds}s ago`;

  const totalMinutes = Math.floor(totalSeconds / 60);
  if (totalMinutes < 60) {
    const secs = totalSeconds % 60;
    return `${totalMinutes}m ${secs}s ago`;
  }

  const totalHours = Math.floor(totalMinutes / 60);
  if (totalHours < 24) {
    const mins = totalMinutes % 60;
    return `${totalHours}h ${mins}m ago`;
  }

  const totalDays = Math.floor(totalHours / 24);
  if (totalDays < 30) {
    const hrs = totalHours % 24;
    return hrs > 0 ? `${totalDays}d ${hrs}h ago` : `${totalDays}d ago`;
  }

  const totalMonths = Math.floor(totalDays / 30);
  if (totalMonths < 12) {
    return `${totalMonths}mo ago`;
  }

  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;
  return months > 0 ? `${years}y ${months}mo ago` : `${years}y ago`;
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
    const coordinatesEl = kmlDocument.querySelector('Placemark coordinates');
    if (!coordinatesEl?.textContent) return null;

    const raw = coordinatesEl.textContent;
    let coords = raw.split('\n');
    if (coords.length === 1) coords = raw.split(' ');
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
  const [totalDistance, setTotalDistance] = useState(0);
  const [totalElevationGain, setTotalElevationGain] = useState(0);
  const [totalMovingTime, setTotalMovingTime] = useState(Infinity);
  const [hoverLabel, setHoverLabel] = useState<string | null>(null);
  const [isMapLoading, setIsMapLoading] = useState(true);

  const handleMapReady = useCallback(
    ({ map, routeLayer }: RideMapContext) => {
      let cancelled = false;
      let loadedActivities: ActivitySummary[] | null = null;

      const currentLocationLayer = new VectorLayer({
        source: new SourceVector({
          features: [new Feature({ geometry: new Point(fromLonLat([-81.797505, 24.546543])) })],
        }),
        zIndex: 999,
      });

      const iconStyle = new Style({
        image: new Icon({ src: assetUrl('/images/profile_pin.png'), scale: 0.4 }),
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

      const endPointVector = new VectorLayer({
        source: new VectorSource<Feature>({ features: [] }),
        style: campingIconStyle,
        zIndex: 2,
      });

      map.addLayer(currentLocationLayer);
      map.addLayer(startLayer);
      map.addLayer(endLayer);
      map.addLayer(riddenRouteVector);
      map.addLayer(endPointVector);

      map.on('click', (e) => {
        map.forEachFeatureAtPixel(
          e.pixel,
          (feature) => {
            if (feature.get('activity') === undefined) return;
            navigate(`/rides/${ride.codename}/blog`, {
              state: { activity_num: feature.get('activity_num') },
            });
          },
          { hitTolerance: 8 },
        );
      });

      map.on('pointermove', (e) => {
        riddenRouteVector
          .getSource()
          ?.getFeatures()
          .forEach((f) => f.setStyle(undefined));

        let hoveredName: string | null = null;
        map.forEachFeatureAtPixel(
          e.pixel,
          (feature) => {
            if (!(feature instanceof Feature) || feature.get('activity') === undefined || hoveredName) {
              return;
            }
            const act = feature.get('activity') as ActivitySummary;
            hoveredName = act.name;
            feature.setStyle(new Style({ stroke: new Stroke({ width: 8, color: 'blue' }) }));
          },
          { hitTolerance: 8 },
        );

        setHoverLabel(hoveredName);
        const targetEl = map.getTargetElement();
        if (targetEl) {
          targetEl.style.cursor = hoveredName ? 'pointer' : '';
        }
      });

      map.on('postrender', () => {
        const zoom = map.getView().getZoom() ?? 2;
        campingIconStyle.getImage()?.setScale(Math.min(0.1, (zoom / 20) ** 2.5));
      });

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

        const refreshingStr = refreshingLocation ? '\nRefreshing location…' : '';
        iconStyle.setText(
          new Text({
            font: '600 12px "Source Sans Pro", Helvetica, sans-serif',
            fill: new Fill({ color: '#1f2937' }),
            backgroundFill: new Fill({ color: 'rgba(255, 255, 255, 0.94)' }),
            backgroundStroke: new Stroke({ color: 'rgba(0, 0, 0, 0.18)', width: 1 }),
            padding: [4, 8, 4, 8],
            offsetY: -68,
            text: `${formatTimeAgo(loc.recorded_time)}${refreshingStr}`,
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
            map.getView().fit(kmlExtent, { padding: [48, 48, 48, 48], maxZoom: 16 });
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
          riddenFeatures.push(
            new Feature({
              type: 'route',
              geometry: geom,
              activity,
              activity_num: index,
            }),
          );
          if (extent) extend(extent, geom.getExtent());
          else extent = [...geom.getExtent()];

          if (activity.name.startsWith('Day ')) {
            const [lat, lon] = JSON.parse(activity.end_latlng) as [number, number];
            endPointFeatures.push(new Feature({ geometry: new Point(fromLonLat([lon, lat])) }));
          }
        });

        riddenRouteVector.getSource()?.addFeatures(riddenFeatures);
        endPointVector.getSource()?.addFeatures(endPointFeatures);

        if (extent) {
          map.getView().fit(extent, { padding: [48, 48, 48, 48], maxZoom: 16 });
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
              if (!cancelled) updateLocation(refreshed ?? jsonOutput, false);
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
              return acc + a.moving_time.split(':').reduce((s, t) => 60 * s + +t, 0);
            }, 0),
          );
          updateLocation(null, false, activities);
          putRiddenRoute(activities);
          setIsMapLoading(false);
        })
        .catch(() => {
          if (!cancelled) setIsMapLoading(false);
        });

      return () => {
        cancelled = true;
      };
    },
    [ride.codename, navigate],
  );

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

        <div className="grid grid-cols-3 divide-x divide-black/10 border border-black/15 rounded-md bg-[#fafafa] my-4">
          <div className="px-2.5 py-3 sm:px-4 sm:py-3.5 text-center">
            <div
              className="flex items-center justify-center gap-1 text-[#646464] uppercase mb-1"
              style={{
                fontFamily: '"Raleway", Helvetica, sans-serif',
                fontSize: '0.62em',
                fontWeight: 800,
                letterSpacing: '0.16em',
              }}
            >
              <RouteIcon size={13} className="text-[#2e59ba] shrink-0" />
              <span className="truncate">Distance</span>
            </div>
            <div className="text-[#3c3b3b] font-bold leading-tight tabular-nums text-lg sm:text-2xl">
              {isMapLoading ? (
                <span
                  className="inline-block h-6 sm:h-7 w-16 rounded bg-black/10 animate-pulse align-middle"
                  aria-label="Loading distance"
                />
              ) : (
                <>
                  {miles}
                  <span className="text-xs sm:text-sm font-normal text-[#646464] ml-0.5">mi</span>
                </>
              )}
            </div>
          </div>

          <div className="px-2.5 py-3 sm:px-4 sm:py-3.5 text-center">
            <div
              className="flex items-center justify-center gap-1 text-[#646464] uppercase mb-1"
              style={{
                fontFamily: '"Raleway", Helvetica, sans-serif',
                fontSize: '0.62em',
                fontWeight: 800,
                letterSpacing: '0.16em',
              }}
            >
              <Mountain size={13} className="text-[#2e59ba] shrink-0" />
              <span className="truncate">Elevation</span>
            </div>
            <div className="text-[#3c3b3b] font-bold leading-tight tabular-nums text-lg sm:text-2xl">
              {isMapLoading ? (
                <span
                  className="inline-block h-6 sm:h-7 w-16 rounded bg-black/10 animate-pulse align-middle"
                  aria-label="Loading elevation"
                />
              ) : (
                <>
                  {elevFt}
                  <span className="text-xs sm:text-sm font-normal text-[#646464] ml-0.5">ft</span>
                </>
              )}
            </div>
          </div>

          <div className="px-2.5 py-3 sm:px-4 sm:py-3.5 text-center">
            <div
              className="flex items-center justify-center gap-1 text-[#646464] uppercase mb-1"
              style={{
                fontFamily: '"Raleway", Helvetica, sans-serif',
                fontSize: '0.62em',
                fontWeight: 800,
                letterSpacing: '0.16em',
              }}
            >
              <Gauge size={13} className="text-[#2e59ba] shrink-0" />
              <span className="truncate">Avg Speed</span>
            </div>
            <div className="text-[#3c3b3b] font-bold leading-tight tabular-nums text-lg sm:text-2xl">
              {isMapLoading ? (
                <span
                  className="inline-block h-6 sm:h-7 w-14 rounded bg-black/10 animate-pulse align-middle"
                  aria-label="Loading average speed"
                />
              ) : (
                <>
                  {avgMph}
                  <span className="text-xs sm:text-sm font-normal text-[#646464] ml-0.5">mph</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div>
          {ride.codename === 'florida-to-alaska' && (
            <Link to="/fundraiser" className="button" style={{ marginLeft: 0 }}>
              <span style={{ color: '#FF0000' }}>fundraiser</span>
            </Link>
          )}
          <Link
            to={`/rides/${ride.codename}/blog`}
            className="button"
            style={{ marginLeft: ride.codename !== 'florida-to-alaska' ? 0 : undefined }}
          >
            Trip Blog
          </Link>
        </div>

        <div className="my-3">
          <div className="planned-line" /> Planned Route
          <br />
          <div className="ridden-line" /> Ridden Route (click on a section to go to the blog for
          that day)
        </div>

        <RideMap
          kmlUrl={`${BACKEND_API_BASE_URL}/static/kmls/${ride.codename}.kml`}
          onMapReady={handleMapReady}
          hoverLabel={hoverLabel}
          loading={isMapLoading}
          loadingLabel="Loading route map..."
        />
      </article>
    </MainLayout>
  );
}
