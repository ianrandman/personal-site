# Frontend Migration Plan: CRA (React 17) → Vite (React 19 + TypeScript)

> **Status:** In Progress (Branch: `feat/vite-frontend-migration`)  
> **Rule:** Keep `frontend-v2/` completely separate from `src/`. Do **not** remove or refactor `src/` until the user explicitly approves the final cutover.

---

## 1. Goals & Constraints

1. **Functional & Visual Parity:** Every route, map interaction, media player, archive fallback, and layout detail should behave and look the same as the current CRA site.
2. **Separate Code Path:** The new frontend lives in `frontend-v2/` with its own `package.json`, `vite.config.ts`, `tsconfig.json`, and `src/`. The legacy `src/` remains untouched except for the minimal Old/New toggle in the header.
3. **Side-by-Side Comparison:**
   - **Old site:** `http://localhost:3000/...`
   - **New site:** `http://localhost:3000/v2/...`
   - A local proxy routes `/v2` (and `/v2/*`) to the Vite dev server and everything else to the CRA dev server, while both talk to the local Python Flask backend (`http://127.0.0.1:5000`).
   - A **v1 / v2 toggle** in the navigation bar lets the user switch between the old and new sites on the exact same route.
4. **No Pushes / Safe Commits:** All work is committed locally on `feat/vite-frontend-migration`. Never commit pre-existing dirty files (`server/database.db`, `server/chromedriver.exe`, etc.).

---

## 2. Target Stack (`frontend-v2/`)

| Layer | Legacy (`src/`) | New (`frontend-v2/`) |
| :--- | :--- | :--- |
| Build Tool | `react-scripts` 5.0.1 (CRA) | **Vite 6+** |
| UI Framework | React 17.0.2 | **React 19** + **TypeScript** |
| Routing | `react-router-dom` 5.2.0 | **React Router v7** (`basename` configurable, `/v2` in dev) |
| Styling | SCSS + Bootstrap 5 + MUI v4 + `main.css` | **Tailwind CSS v4** + preserved layout/widget CSS |
| Maps | `ol` 6.14.1 + `@bayer/ol-kit` | **`ol` 10+** (pure OpenLayers, dropping `@bayer/ol-kit`) |
| Media / Gallery | `react-photo-album`, `react-image-gallery`, `react-h5-audio-player`, `react-hls-player`, `react-markdown` | Modern React 19-compatible equivalents / native HTML5 `<audio>` & `<video>` / `hls.js` |
| Icons | 6 `@fortawesome/*` packages | **Inline SVGs / `lucide-react`** |
| SEO / Meta | `react-helmet-async` | React 19 native `<title>` / `<meta>` hoisting + canonical `<link>` effect |

---

## 3. Preserved Quirks & Behavioral Invariants (From Commit History)

These behaviors were intentionally built over 219 commits in `ianrandman/personal-site` and **must** be preserved in `frontend-v2/`:

### 3.1 Map & OpenLayers (`RouteMap` & `Blog`)
- **Custom `DblClickDragZoom` (`f00d202`, `38f505a`, `af7e536`, `fcaf9e8`):** Double-tap/double-click + drag up/down zooms smoothly with inertia on mobile and desktop without triggering accidental zoom when panning twice.
- **Disabled map rotation (`c0b5ad2`):** `enableRotation: false` on `View` and `PinchRotate` deactivated.
- **Google Maps tile sources + Bike overlay (`2535456`, `da65f53`):**
  - Base: `https://mt0.google.com/vt/lyrs=m&hl=en&x={x}&y={y}&z={z}&s=Ga` (maxZoom 22)
  - Satellite: `https://mt0.google.com/vt/lyrs=y&hl=en&x={x}&y={y}&z={z}&s=Ga` (maxZoom 19)
  - Bike overlay: `lyrs=m,bike` / `lyrs=y,bike`
- **Custom Map Controls (`74cc5ec`, `e0e97cd`, `fb8c2ee`, `e9712ac`):** Satellite toggle (`🛰️`), Bike overlay toggle (`🚲`), Photos toggle on Blog (`📷`), and iOS-specific fullscreen toggle (`⤢` with black background `76c56a4`, since iOS Safari lacks standard Fullscreen API).
- **KML & Start/End Markers (`5507b93`, `6ef99f1`, `3c0105a`, `3b573ad`):**
  - Parse KML coordinates with fallback when start == end (`coordinatesArray[length - 10]`).
  - Handle rides with **no activities yet** gracefully (do not crash or fit empty extent; place current location at KML start).
  - Start/end markers at `zIndex: 3`, current location pin at `zIndex: 999`.
- **Hover & Click on `RouteMap` (`445590d`):**
  - `pointermove` resets all `riddenRouteVector` feature styles before highlighting the hovered activity (`width: 8, color: 'blue'`).
  - Clicking an activity navigates to `blog` with `activity_num` state.
- **Dynamic camping icon scaling (`postrender`):** Scale camping icons by `Math.min(0.1, (zoom / 20) ** 2.5)`.

### 3.2 Blog & Media (`Blog`)
- **Per-activity URLs + Browser History (`189a36c`, `59a5c24`, `b3f4876`, `b25c4d1`):**
  - URL updates to `/rides/:codename/blog/:id` (with `/v2` prefix when in v2!) using router navigation rather than hardcoded root paths.
  - Back/Forward browser buttons must work seamlessly.
  - `/rides/:codename` redirects to `/rides/:codename/blog`; `/routeMap` redirects to `/rides/florida-to-alaska/route-map`; `/blog` and `/blog/:id` redirect to `florida-to-alaska`.
- **Prev/Next Button Scroll Preservation (`28cccd0`, `2990945`):**
  - Prev/Next buttons render as `<a href=...>` links (for middle-click/accessibility) and preserve vertical screen position (`scrollOffset = el.offsetTop - window.scrollY`) across activity switches.
- **Video Freeze Prevention (`a1b6a97`):** Videos do **not** auto-mount/preload all HLS streams at once; render thumbnail + play button first, mounting HLS player only on click.
- **Image Gallery Sizing (`28a630c`, `bb08c53`, `d03d30f`, `e9e2588`):**
  - Thumbnails have uniform `69px` height, `width: unset`, aspect ratio preserved, no letterboxing, and styled horizontal scrollbar on mobile/desktop.

### 3.3 Press, About, Resume, Rides, Admin
- **Press (`42c99d2`, `fb25638`):**
  - Commented-out dead cards stay excluded.
  - Images (`image_archive_url`) and MP3 audio (`mp3_archive_url`) fall back to Wayback Machine archive URLs on `onError`.
  - Clicking the audio player calls `e.stopPropagation()` so it doesn't open the article link.
- **About (`About.js`):**
  - Columns photo album of Google Photos URLs with dimensions parsed from `=w(\d+)-h(\d+)`.
- **Rides (`008b049`, `264e805`):**
  - Cards preserve array order (`order: index`), dark bottom gradient overlay, yellow star for `starred` rides, and top-right `Route` button linking to `/rides/:codename/route-map`.
- **Resume (`5590a4d`):**
  - Renders PDF from backend `/static/ian_randman_resume.pdf` with a Download button.
- **Admin (`d9640bf`):**
  - Ride dropdown sorted newest-first by `startDate`; submits JSON POST to `/admin`.

### 3.4 Layout & Navigation
- **Fundraiser link (`Navigation.js`, `Hamburger.js`):** Rendered in red (`#FF0000`) in both desktop nav and mobile drawer.
- **Blog & RouteMap header (`ad4335b`, `2cc24ca`):** Special `rides-back-title` / `rides-back-link` (`← Back to all rides`) appears only on Blog and RouteMap.
- **Home image bleed (`d38fdc4`):** `.home-image` bleeds to card edges (`width: calc(100% + 6em)` on desktop, `+ 3em` on mobile, `height: 300px`, `object-fit: cover`).

---

## 4. Route & Component Migration Matrix

| Route / Area | Legacy File | `frontend-v2/` File | Status |
| :--- | :--- | :--- | :--- |
| App Router & Shell | `src/App.js`, `src/layouts/Main.js` | `src/App.tsx`, `src/layouts/MainLayout.tsx` | Implemented |
| Navigation & Mobile Drawer | `Navigation.js`, `Hamburger.js` | `src/components/Navigation.tsx` | Implemented |
| Sidebar & Contact Icons | `SideBar.js`, `ContactIcons.js` | `src/components/SideBar.tsx`, `ContactIcons.tsx` | Implemented |
| Home (`/`) | `src/pages/Index.js` | `src/pages/HomePage.tsx` | Implemented |
| About (`/about`) | `src/pages/About.js` | `src/pages/AboutPage.tsx` | Implemented |
| Rides (`/rides`) | `src/pages/Rides.js` | `src/pages/RidesPage.tsx` | Implemented |
| RouteMap (`/rides/:codename/route-map`) | `src/pages/RouteMap.js`, `DblClickDragZoom.js` | `src/pages/RouteMapPage.tsx`, `src/lib/DblClickDragZoom.ts` | Implemented |
| Blog (`/rides/:codename/blog/:id?`) | `src/pages/Blog.js` | `src/pages/BlogPage.tsx` | Implemented |
| Resume (`/resume`) | `src/pages/Resume.js` | `src/pages/ResumePage.tsx` | Implemented |
| Press (`/press`) | `src/pages/Press.js` | `src/pages/PressPage.tsx` | Implemented |
| Contact (`/contact`) | `src/pages/Contact.js` | `src/pages/ContactPage.tsx` | Implemented |
| Fundraiser (`/fundraiser`) | `src/pages/Fundraiser.js` | `src/pages/FundraiserPage.tsx` | Implemented |
| Admin (`/admin`) | `src/pages/Admin.js` | `src/pages/AdminPage.tsx` | Implemented |
| 404 (`*`) | `src/pages/NotFound.js` | `src/pages/NotFoundPage.tsx` | Implemented |

---

## 5. Local Side-by-Side Architecture

```
Browser
  ├── http://localhost:3000/*       ──▶ Local Proxy (:3000) ──▶ CRA Dev Server (:3001)  [Legacy v1]
  └── http://localhost:3000/v2/*    ──▶ Local Proxy (:3000) ──▶ Vite Dev Server (:5173) [New v2]
                                                                       │
Both frontends fetch API/static assets ────────────────────────────────┴──▶ Flask Backend (:5000)
```

---

## 6. Final Cutover Checklist (Requires Explicit User Approval)

- [ ] User signs off on side-by-side comparison across all routes.
- [ ] Move `frontend-v2/` contents to root (or update Amplify `appRoot` / build settings).
- [ ] Remove legacy `src/` CRA files, `react-scripts`, `react-snap`, MUI v4, Bootstrap, and old toggle.
- [ ] Set Vite `base` back to `/` and merge `feat/vite-frontend-migration` into `main`.
