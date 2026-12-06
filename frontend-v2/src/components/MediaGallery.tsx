import { useCallback, useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  Maximize2,
  Pause,
  Play,
  Video,
  X,
} from 'lucide-react';

export interface MediaItem {
  original: string;
  thumbnail: string;
  embedUrl?: string;
}

function HlsVideoPlayer({
  src,
  poster,
  fullscreen,
}: {
  src: string;
  poster: string;
  fullscreen: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    if (!started || !videoRef.current) return undefined;
    const video = videoRef.current;

    if (Hls.isSupported()) {
      const hls = new Hls();
      hls.loadSource(src);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        video.play().catch(() => {});
      });
      return () => hls.destroy();
    }
    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = src;
      video.play().catch(() => {});
    }
    return undefined;
  }, [started, src]);

  if (!started) {
    return (
      <div
        className="relative w-full h-full flex items-center justify-center"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={poster}
          alt="Video thumbnail"
          className="max-w-full max-h-full object-contain block"
          loading="lazy"
        />
        <button
          type="button"
          className="play-button"
          aria-label="Play video"
          onClick={() => setStarted(true)}
        />
      </div>
    );
  }

  return (
    <video
      ref={videoRef}
      controls
      playsInline
      onClick={(e) => e.stopPropagation()}
      className={
        fullscreen
          ? 'max-w-full max-h-full bg-black block'
          : 'w-full h-full object-contain bg-black block'
      }
    />
  );
}

export default function MediaGallery({ items }: { items: MediaItem[] }) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const [showHud, setShowHud] = useState(true);
  const [showDrawer, setShowDrawer] = useState(false);
  const [playing, setPlaying] = useState(false);
  const thumbRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  const prev = useCallback(() => {
    setCurrentIndex((i) => (i > 0 ? i - 1 : items.length - 1));
  }, [items.length]);

  const next = useCallback(() => {
    setCurrentIndex((i) => (i < items.length - 1 ? i + 1 : 0));
  }, [items.length]);

  const closeFullscreen = useCallback(() => {
    setFullscreen(false);
    setShowDrawer(false);
  }, []);

  useEffect(() => {
    if (!playing || items.length <= 1) return undefined;
    const timer = window.setInterval(next, 3500);
    return () => window.clearInterval(timer);
  }, [playing, items.length, next]);

  useEffect(() => {
    const activeThumb = thumbRefs.current[currentIndex];
    if (activeThumb) {
      activeThumb.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
  }, [currentIndex]);

  useEffect(() => {
    if (fullscreen) {
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = '';
      };
    }
    return undefined;
  }, [fullscreen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'ArrowLeft') prev();
      else if (e.key === 'ArrowRight') next();
      else if (e.key === 'Escape' && fullscreen) closeFullscreen();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [prev, next, fullscreen, closeFullscreen]);

  if (items.length === 0) return null;
  const current = items[currentIndex] || items[0];

  return (
    <>
      {/* Inline Carousel */}
      <div className="w-full select-none">
        <div
          className="relative w-full bg-[#141416] border border-black/15 rounded-xs flex items-center justify-center overflow-hidden"
          style={{ height: 'clamp(300px, 55vh, 520px)' }}
          onTouchStart={(e) => {
            const t = e.touches[0];
            touchStart.current = t ? { x: t.clientX, y: t.clientY } : null;
          }}
          onTouchEnd={(e) => {
            if (!touchStart.current) return;
            const t = e.changedTouches[0];
            if (!t) return;
            const dx = t.clientX - touchStart.current.x;
            const dy = t.clientY - touchStart.current.y;
            touchStart.current = null;
            if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
              if (dx > 0) prev();
              else next();
            }
          }}
        >
          {current.embedUrl ? (
            <HlsVideoPlayer
              key={`inline-${currentIndex}-${current.embedUrl}`}
              src={current.embedUrl}
              poster={current.original}
              fullscreen={false}
            />
          ) : (
            <img
              src={current.original}
              alt=""
              loading="lazy"
              onClick={() => {
                setShowHud(true);
                setFullscreen(true);
              }}
              className="max-w-full max-h-full object-contain block cursor-zoom-in"
            />
          )}

          <div
            className="absolute top-3 left-3 px-2.5 py-1 rounded-full text-xs font-medium text-white/90 bg-black/55 backdrop-blur-xs pointer-events-none"
            style={{ letterSpacing: '0.04em' }}
          >
            {currentIndex + 1} / {items.length}
          </div>

          <div className="absolute top-3 right-3 flex items-center gap-1.5">
            {items.length > 1 && (
              <button
                type="button"
                aria-label={playing ? 'Pause slideshow' : 'Play slideshow'}
                onClick={() => setPlaying((p) => !p)}
                className="gallery-pill-btn"
              >
                {playing ? <Pause size={16} /> : <Play size={16} />}
              </button>
            )}
            <button
              type="button"
              aria-label="Open fullscreen"
              onClick={() => {
                setShowHud(true);
                setFullscreen(true);
              }}
              className="gallery-pill-btn"
            >
              <Maximize2 size={16} />
            </button>
          </div>

          {items.length > 1 && (
            <>
              <button
                type="button"
                aria-label="Previous slide"
                onClick={prev}
                className="gallery-nav-btn left-3"
              >
                <ChevronLeft size={22} />
              </button>
              <button
                type="button"
                aria-label="Next slide"
                onClick={next}
                className="gallery-nav-btn right-3"
              >
                <ChevronRight size={22} />
              </button>
            </>
          )}
        </div>

        {items.length > 1 && (
          <div className="image-gallery-thumbnails pt-2">
            {items.map((item, idx) => {
              const active = idx === currentIndex;
              return (
                <button
                  key={`${item.thumbnail}-${idx}`}
                  ref={(el) => {
                    thumbRefs.current[idx] = el;
                  }}
                  type="button"
                  onClick={() => setCurrentIndex(idx)}
                  className="gallery-thumb-btn relative"
                  style={{
                    border: active ? '2px solid #2e59ba' : '2px solid transparent',
                    borderRadius: '3px',
                    opacity: active ? 1 : 0.65,
                  }}
                >
                  <img
                    src={item.thumbnail}
                    alt=""
                    loading="lazy"
                    style={{ height: '64px', width: 'auto', display: 'block', borderRadius: '2px' }}
                  />
                  {item.embedUrl && (
                    <span className="absolute bottom-1 right-1 bg-black/70 text-white rounded-xs p-0.5 pointer-events-none">
                      <Video size={11} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Edge-to-edge Fullscreen Lightbox (no permanent bottom strip squeezing landscape) */}
      {fullscreen && (
        <div
          className="fixed inset-0 z-[10050] bg-black w-screen h-dvh select-none overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Fullscreen media viewer"
          onClick={() => setShowHud((h) => !h)}
          onTouchStart={(e) => {
            const t = e.touches[0];
            touchStart.current = t ? { x: t.clientX, y: t.clientY } : null;
          }}
          onTouchEnd={(e) => {
            if (!touchStart.current) return;
            const t = e.changedTouches[0];
            if (!t) return;
            const dx = t.clientX - touchStart.current.x;
            const dy = t.clientY - touchStart.current.y;
            touchStart.current = null;
            if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) {
              if (dx > 0) prev();
              else next();
            } else if (dy > 90 && Math.abs(dy) > Math.abs(dx)) {
              closeFullscreen();
            }
          }}
        >
          {/* Full-viewport media stage */}
          <div className="w-full h-full flex items-center justify-center">
            {current.embedUrl ? (
              <HlsVideoPlayer
                key={`fs-${currentIndex}-${current.embedUrl}`}
                src={current.embedUrl}
                poster={current.original}
                fullscreen
              />
            ) : (
              <img
                src={current.original}
                alt=""
                className="w-full h-full object-contain block"
              />
            )}
          </div>

          {/* Floating HUD (tap anywhere to toggle) */}
          {showHud && (
            <>
              <div
                className="absolute top-0 left-0 right-0 flex items-center justify-between px-4 py-3 bg-gradient-to-b from-black/70 to-transparent"
                onClick={(e) => e.stopPropagation()}
              >
                <span className="text-white/90 text-sm font-medium">
                  {currentIndex + 1} / {items.length}
                </span>

                <div className="flex items-center gap-2">
                  {items.length > 1 && (
                    <>
                      <button
                        type="button"
                        aria-label={playing ? 'Pause slideshow' : 'Play slideshow'}
                        onClick={() => setPlaying((p) => !p)}
                        className="gallery-pill-btn"
                      >
                        {playing ? <Pause size={16} /> : <Play size={16} />}
                      </button>
                      <button
                        type="button"
                        aria-label="Toggle thumbnails"
                        onClick={() => setShowDrawer((d) => !d)}
                        className="gallery-pill-btn"
                      >
                        <LayoutGrid size={16} />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    aria-label="Close fullscreen"
                    onClick={closeFullscreen}
                    className="gallery-pill-btn"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              {items.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Previous slide"
                    onClick={(e) => {
                      e.stopPropagation();
                      prev();
                    }}
                    className="gallery-nav-btn left-3"
                  >
                    <ChevronLeft size={24} />
                  </button>
                  <button
                    type="button"
                    aria-label="Next slide"
                    onClick={(e) => {
                      e.stopPropagation();
                      next();
                    }}
                    className="gallery-nav-btn right-3"
                  >
                    <ChevronRight size={24} />
                  </button>
                </>
              )}
            </>
          )}

          {/* Optional overlay thumbnail picker drawer */}
          {showDrawer && (
            <div
              className="absolute bottom-0 left-0 right-0 bg-black/85 backdrop-blur-md p-3 border-t border-white/15"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="image-gallery-thumbnails">
                {items.map((item, idx) => (
                  <button
                    key={`fs-thumb-${item.thumbnail}-${idx}`}
                    type="button"
                    onClick={() => {
                      setCurrentIndex(idx);
                      setShowDrawer(false);
                    }}
                    className="gallery-thumb-btn relative"
                    style={{
                      border: idx === currentIndex ? '2px solid #60a5fa' : '2px solid transparent',
                      borderRadius: '3px',
                      opacity: idx === currentIndex ? 1 : 0.65,
                    }}
                  >
                    <img
                      src={item.thumbnail}
                      alt=""
                      loading="lazy"
                      style={{ height: '56px', width: 'auto', display: 'block' }}
                    />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
