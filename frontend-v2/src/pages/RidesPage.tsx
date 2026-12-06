import { Link } from 'react-router-dom';
import { Map as MapIcon, Star } from 'lucide-react';
import MainLayout from '../layouts/MainLayout';
import { rides } from '../data/rides';
import { assetUrl } from '../lib/config';

export default function RidesPage() {
  return (
    <MainLayout title="Rides">
      <article className="post" id="rides">
        <header>
          <div className="title">
            <h2 data-testid="heading">
              <Link to="/rides">Rides</Link>
            </h2>
          </div>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pb-4">
          {rides.map((ride) => (
            <div
              key={ride.codename}
              className="relative overflow-hidden border border-[#f4f4f4] rounded-[0.375rem] bg-black"
            >
              <Link
                to={`/rides/${ride.codename}/blog`}
                className="block border-b-0"
                style={{ borderBottom: 0 }}
              >
                <div className="ride-card-image-container">
                  <img
                    src={assetUrl(`/images/ride_images/${ride.codename}.jpg`)}
                    alt={ride.title}
                    className="w-full h-auto block"
                    loading="lazy"
                  />
                </div>
                <div className="absolute inset-0 pointer-events-none flex flex-col justify-between p-4">
                  <div>
                    {ride.starred && (
                      <Star
                        size={20}
                        fill="#fff200"
                        color="#fff200"
                        className="drop-shadow"
                        aria-label="Featured ride"
                      />
                    )}
                  </div>
                  <div className="text-[#e7e7e7]">
                    <p
                      className="font-bold m-0 text-[#e7e7e7]"
                      style={{ fontSize: '1.25rem', lineHeight: 1.2 }}
                    >
                      {ride.title}
                    </p>
                    <p
                      className="m-0 mt-1 text-[#e7e7e7]"
                      style={{ fontSize: '1rem', lineHeight: 1.35 }}
                    >
                      {ride.description}
                    </p>
                  </div>
                </div>
              </Link>

              <Link
                to={`/rides/${ride.codename}/route-map`}
                className="maps-button"
                style={{ borderBottom: '1px solid rgba(0, 0, 0, 0.15)' }}
              >
                <MapIcon size={14} /> Route
              </Link>
            </div>
          ))}
        </div>
      </article>
    </MainLayout>
  );
}
