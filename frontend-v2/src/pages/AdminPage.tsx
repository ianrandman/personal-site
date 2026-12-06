import { type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import MainLayout from '../layouts/MainLayout';
import { rides } from '../data/rides';
import { fetchBackend } from '../lib/config';

export default function AdminPage() {
  const sortedRides = [...rides].sort(
    (a, b) => new Date(`${b.startDate}-01`).getTime() - new Date(`${a.startDate}-01`).getTime(),
  );

  const submitAdmin = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const jsonData: Record<string, string> = {};
    data.forEach((value, key) => {
      jsonData[key] = String(value);
    });

    fetchBackend('/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(jsonData),
    })
      .then((response) => response.json())
      .then((jsonOutput) => {
        alert(JSON.stringify(jsonOutput));
      })
      .catch((err) => {
        alert(`Error: ${String(err)}`);
      });
  };

  return (
    <MainLayout title="Admin">
      <article className="post" id="admin">
        <header>
          <div className="title">
            <h2 data-testid="heading">
              <Link to="/admin">Admin</Link>
            </h2>
          </div>
        </header>
        <form onSubmit={submitAdmin}>
          <div className="space-y-2 pb-6">
            <label htmlFor="request_type" className="block font-bold">
              Choose a request type:
            </label>
            <select id="request_type" name="request_type">
              <option value="update_google_location_share_link">Update Google Share Link</option>
              <option value="update_location_zoleo">Update Location with ZOLEO</option>
              <option value="fetch_new_strava_activities">Fetch New Strava Activities</option>
              <option value="delete_recent_strava_activity">Delete Recent Strava Activity</option>
              <option value="update_strava_activity">
                Update Strava Activity (requires Strava activity ID)
              </option>
              <option value="delete_strava_activity">
                Delete Strava Activity (requires Strava activity ID)
              </option>
            </select>

            <label htmlFor="ride_codename" className="block font-bold">
              Choose a ride:
            </label>
            <select id="ride_codename" name="ride_codename">
              {sortedRides.map((ride) => (
                <option key={ride.codename} value={ride.codename}>
                  {ride.title}
                </option>
              ))}
            </select>

            <label htmlFor="google_location_share_link" className="block font-bold">
              Google Share Link
            </label>
            <input
              id="google_location_share_link"
              type="text"
              placeholder="Enter Google share link"
              name="google_location_share_link"
            />

            <label htmlFor="update_location_zoleo" className="block font-bold">
              ZOLEO Check-in Text
            </label>
            <input
              id="update_location_zoleo"
              type="text"
              placeholder="Paste the message from the ZOLEO check-in"
              name="update_location_zoleo"
            />

            <label htmlFor="strava_activity_id" className="block font-bold">
              Strava Activity ID
            </label>
            <input
              id="strava_activity_id"
              type="text"
              placeholder="Enter Strava activity ID"
              name="strava_activity_id"
            />

            <label htmlFor="password" className="block font-bold">
              Password
            </label>
            <input
              id="password"
              type="password"
              placeholder="Enter Password"
              name="password"
              required
            />

            <button type="submit" className="legacy-btn">
              Submit
            </button>
          </div>
        </form>
      </article>
    </MainLayout>
  );
}
