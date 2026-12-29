import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const RIDES_PATH = resolve(__dirname, '../src/data/rides.json');
const OUTPUT_PATH = resolve(__dirname, '../../public/sitemap.xml');

const BASE_HOSTNAME = 'https://www.ianrandman.com';
const envBackendUrl = process.env.VITE_BACKEND_API_BASE_URL;
const BACKEND_URL =
  process.env.SITEMAP_BACKEND_URL ||
  (envBackendUrl && !/127\.0\.0\.1|localhost/.test(envBackendUrl)
    ? envBackendUrl
    : 'https://seklmtsivdbuy4m7ne5vl463qa0tqavh.lambda-url.us-east-1.on.aws');

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function serializeSitemap(routes) {
  const urls = routes
    .map((route) => {
      const lines = [
        '  <url>',
        `    <loc>${escapeXml(`${BASE_HOSTNAME}${route.path}`)}</loc>`,
        `    <priority>${route.priority ?? 0}</priority>`,
        `    <changefreq>${escapeXml(route.changefreq || 'never')}</changefreq>`,
      ];
      if (route.lastmod) {
        lines.push(`    <lastmod>${escapeXml(route.lastmod)}</lastmod>`);
      }
      lines.push('  </url>');
      return lines.join('\n');
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

async function main() {
  const rides = JSON.parse(await readFile(RIDES_PATH, 'utf-8'));

  const routes = [
    { path: '/', changefreq: 'weekly', priority: 1 },
    { path: '/about', changefreq: 'weekly', priority: 0.3 },
    { path: '/rides', changefreq: 'weekly', priority: 0.3 },
    { path: '/fundraiser', changefreq: 'weekly', priority: 0.3 },
    { path: '/contact', changefreq: 'weekly', priority: 0.3 },
    { path: '/resume', changefreq: 'weekly', priority: 0.3 },
    { path: '/press', changefreq: 'weekly', priority: 0.3 },
  ];

  const fetchWithRetry = async (url, retries = 3) => {
    for (let attempt = 0; attempt <= retries; attempt++) {
      const response = await fetch(url);
      if (response.ok) return response;
      if ((response.status === 429 || response.status >= 500) && attempt < retries) {
        await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
        continue;
      }
      return response;
    }
  };

  for (const ride of rides) {
    const response = await fetchWithRetry(
      `${BACKEND_URL}/strava?get_all=True&ride_codename=${encodeURIComponent(ride.codename)}`,
    );
    if (!response.ok) {
      throw new Error(
        `Failed to fetch activities for ${ride.codename}: HTTP ${response.status}`,
      );
    }
    const activities = await response.json();
    if (!Array.isArray(activities)) {
      throw new Error(`Unexpected response payload for ${ride.codename}`);
    }

    const lastActivity = activities[activities.length - 1];
    const rideLastMod = lastActivity
      ? new Date(lastActivity.start_date * 1000).toISOString()
      : new Date(`${ride.startDate}-01`).toISOString();

    const activityRoutes = activities.map((activity) => ({
      path: `/rides/${ride.codename}/blog/${activity.id}`,
      lastmod: new Date(activity.start_date * 1000).toISOString(),
      changefreq: 'weekly',
      priority: 0.45,
    }));

    routes.push(
      ...activityRoutes,
      {
        path: `/rides/${ride.codename}`,
        lastmod: rideLastMod,
        changefreq: 'daily',
        priority: 0.75,
      },
      {
        path: `/rides/${ride.codename}/blog`,
        lastmod: rideLastMod,
        changefreq: 'daily',
        priority: 0.55,
      },
      {
        path: `/rides/${ride.codename}/route-map`,
        lastmod: rideLastMod,
        changefreq: 'weekly',
        priority: 0.5,
      },
    );
  }

  const xml = serializeSitemap(routes);
  await writeFile(OUTPUT_PATH, xml, 'utf-8');
  console.log(`Generated ${OUTPUT_PATH} with ${routes.length} URLs.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
