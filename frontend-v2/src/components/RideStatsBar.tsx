import { Gauge, Mountain, Route as RouteIcon } from 'lucide-react';

interface RideStatsBarProps {
  distanceMeters: number;
  elevationGainMeters: number;
  movingTime: number | string;
  loading?: boolean;
  className?: string;
}

function parseMovingTimeSeconds(movingTime: number | string): number {
  if (typeof movingTime === 'number') return movingTime;
  const seconds = movingTime
    .split(':')
    .reduce((acc, part) => 60 * acc + Number(part), 0);
  return Number.isFinite(seconds) ? seconds : 0;
}

const STAT_LABEL_STYLE = {
  fontFamily: '"Raleway", Helvetica, sans-serif',
  fontSize: '0.62em',
  fontWeight: 800,
  letterSpacing: '0.16em',
} as const;

export default function RideStatsBar({
  distanceMeters,
  elevationGainMeters,
  movingTime,
  loading = false,
  className = 'my-4',
}: RideStatsBarProps) {
  const movingTimeSeconds = parseMovingTimeSeconds(movingTime);
  const miles = parseFloat((distanceMeters / 1609.344).toFixed(1)).toLocaleString();
  const elevFt = parseFloat((elevationGainMeters * 3.28084).toFixed(0)).toLocaleString();
  const avgMph =
    distanceMeters > 0 && movingTimeSeconds > 0 && Number.isFinite(movingTimeSeconds)
      ? parseFloat((((distanceMeters / 1609.344) * 3600) / movingTimeSeconds).toFixed(1)).toLocaleString()
      : '0.0';

  return (
    <div
      className={`grid grid-cols-3 divide-x divide-black/10 border border-black/15 rounded-md bg-[#fafafa] ${className}`}
    >
      <div className="px-2.5 py-3 sm:px-4 sm:py-3.5 text-center">
        <div
          className="flex items-center justify-center gap-1 text-[#646464] uppercase mb-1"
          style={STAT_LABEL_STYLE}
        >
          <RouteIcon size={13} className="text-[#2e59ba] shrink-0" />
          <span className="truncate">Distance</span>
        </div>
        <div className="text-[#3c3b3b] font-bold leading-tight tabular-nums text-lg sm:text-2xl">
          {loading ? (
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
          style={STAT_LABEL_STYLE}
        >
          <Mountain size={13} className="text-[#2e59ba] shrink-0" />
          <span className="truncate">Elevation</span>
        </div>
        <div className="text-[#3c3b3b] font-bold leading-tight tabular-nums text-lg sm:text-2xl">
          {loading ? (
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
          style={STAT_LABEL_STYLE}
        >
          <Gauge size={13} className="text-[#2e59ba] shrink-0" />
          <span className="truncate">Avg Speed</span>
        </div>
        <div className="text-[#3c3b3b] font-bold leading-tight tabular-nums text-lg sm:text-2xl">
          {loading ? (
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
  );
}
