import { useCallback, useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { ChevronLeft, ChevronRight, Maximize2, Minimize2, Pause, Play, Video, X } from 'lucide-react';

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
        className="relative w-full flex items-center justify-center"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={poster}
          alt="Video thumbnail"
          className={
            fullscreen
              ? 'max-w-full max-h-full object-contain block'
              : 'w-full h-auto max-h-[75vh] object-contain block'
          }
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
          : 'w-full max-h-[75vh] bg-black block'
      }
    />
  );
}

export default function MediaGallery({ items }: { items: MediaItem[] }) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const [showHud, setShowHud] = useState(true);
  const [playing, setPlaying] = useState(false);

  const inlineThumbRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const fsThumbRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const lightboxRef = useRef<HTMLDivElement | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  const prev = useCallback(() => {
    setCurrentIndex((i) => (i > 0 ? i - 1 : items.length - 1));
  }, [items.length]);

  const next = useCallback(() => {
    setCurrentIndex((i) => (i < items.length - 1 ? i + 1 : 0));
  }, [items.length]);

  const enterFullscreen = useCallback(() => {
    setShowHud(true);
    setFullscreen(true);
    if (!window.history.state?.galleryFullscreen) {
      window.history.pushState({ ...window.history.state, galleryFullscreen: true }, '');
    }
  }, []);

  const exitFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    setFullscreen(false);
    if (window.history.state?.galleryFullscreen) {
      window.history.back();
    }
  }, []);

  // Request native browser fullscreen when lightbox opens (hides mobile address bar)
  // and intercept Android Back button (popstate) to close fullscreen instead of navigating away
  useEffect(() => {
    if (!fullscreen || !lightboxRef.current) return undefined;
    const el = lightboxRef.current;

    if (el.requestFullscreen && document.fullscreenEnabled && !document.fullscreenElement) {
      el.requestFullscreen().catch(() => {});
    }

    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setFullscreen(false);
        if (window.history.state?.galleryFullscreen) {
          window.history.back();
        }
      }
    };

    const onPopState = () => {
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
      setFullscreen(false);
    };

    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('popstate', onPopState);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('popstate', onPopState);
    };
  }, [fullscreen]);

  // Preload adjacent images for instant navigation
  useEffect(() => {
    if (items.length <= 1) return;
    const indices = [
      (currentIndex + 1) % items.length,
      (currentIndex - 1 + items.length) % items.length,
    ];
    indices.forEach((idx) => {
      const item = items[idx];
      if (item && !item.embedUrl) {
        const img = new Image();
        img.src = item.original;
      }
    });
  }, [currentIndex, items]);

  useEffect(() => {
    if (!playing || items.length <= 1) return undefined;
    const timer = window.setInterval(next, 3500);
    return () => window.clearInterval(timer);
  }, [playing, items.length, next]);

  useEffect(() => {
    inlineThumbRefs.current[currentIndex]?.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
      inline: 'center',
    });
    fsThumbRefs.current[currentIndex]?.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
      inline: 'center',
    });
  }, [currentIndex, fullscreen]);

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
      else if (e.key === 'Escape' && fullscreen) exitFullscreen();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [prev, next, fullscreen, exitFullscreen]);

  if (items.length === 0) return null;
  const current = items[currentIndex] || items[0];

  return (
    <>
      {/* Inline Carousel: natural aspect ratio (zero black bars in portrait or landscape) */}
      <div className="w-full select-none">
        <div
          className="relative w-full flex items-center justify-center overflow-hidden"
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
              onClick={enterFullscreen}
              className="w-full h-auto max-h-[75vh] object-contain mx-auto block cursor-zoom-in"
            />
          )}

          {items.length > 1 && (
            <div
              className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full text-xs font-medium text-white/95 bg-black/55 backdrop-blur-xs pointer-events-none"
              style={{ letterSpacing: '0.04em' }}
            >
              {currentIndex + 1} / {items.length}
            </div>
          )}

          <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
            {items.length > 1 && (
              <button
                type="button"
                aria-label={playing ? 'Pause slideshow' : 'Play slideshow'}
                onClick={() => setPlaying((p) => !p)}
                className="gallery-pill-btn"
              >
                {playing ? <Pause size={15} /> : <Play size={15} />}
              </button>
            )}
            <button
              type="button"
              aria-label="Open fullscreen"
              onClick={enterFullscreen}
              className="gallery-pill-btn"
            >
              <Maximize2 size={15} />
            </button>
          </div>

          {items.length > 1 && (
            <>
              <button
                type="button"
                aria-label="Previous slide"
                onClick={prev}
                className="gallery-nav-btn left-2.5"
              >
                <ChevronLeft size={22} />
              </button>
              <button
                type="button"
                aria-label="Next slide"
                onClick={next}
                className="gallery-nav-btn right-2.5"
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
                    inlineThumbRefs.current[idx] = el;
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

      {/* Fullscreen Lightbox: native requestFullscreen + floating overlay filmstrip (tap photo to toggle HUD) */}
      {fullscreen && (
        <div
          ref={lightboxRef}
          className="fixed inset-0 z-[10050] bg-black w-screen h-dvh select-none overflow-hidden"
          style={{ touchAction: 'none', overscrollBehavior: 'none' }}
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
            if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
              if (dx > 0) prev();
              else next();
            } else if (dy > 90 && Math.abs(dy) > Math.abs(dx)) {
              exitFullscreen();
            }
          }}
        >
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

          {showHud && (
            <>
              {/* Top floating bar */}
              <div
                className="absolute top-0 left-0 right-0 flex items-center justify-between px-4 py-2.5 bg-gradient-to-b from-black/75 to-transparent"
                onClick={(e) => e.stopPropagation()}
              >
                <span className="text-white/95 text-sm font-medium">
                  {currentIndex + 1} / {items.length}
                </span>
                <div className="flex items-center gap-2">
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
                    aria-label="Exit fullscreen"
                    onClick={exitFullscreen}
                    className="gallery-pill-btn"
                  >
                    <Minimize2 size={16} />
                  </button>
                  <button
                    type="button"
                    aria-label="Close fullscreen"
                    onClick={exitFullscreen}
                    className="gallery-pill-btn"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              {/* Prev / Next arrows */}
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

              {/* Floating translucent bottom filmstrip (overlays bottom edge; tap photo to hide) */}
              {items.length > 1 && (
                <div
                  className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/85 via-black/55 to-transparent pt-4 pb-2 px-3"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="image-gallery-thumbnails justify-start sm:justify-center">
                    {items.map((item, idx) => {
                      const active = idx === currentIndex;
                      return (
                        <button
                          key={`fs-thumb-${item.thumbnail}-${idx}`}
                          ref={(el) => {
                            fsThumbRefs.current[idx] = el;
                          }}
                          type="button"
                          onClick={() => setCurrentIndex(idx)}
                          className="gallery-thumb-btn relative"
                          style={{
                            border: active ? '2px solid #60a5fa' : '2px solid transparent',
                            borderRadius: '3px',
                            opacity: active ? 1 : 0.55,
                          }}
                        >
                          <img
                            src={item.thumbnail}
                            alt=""
                            loading="lazy"
                            className="h-10 sm:h-12 w-auto block rounded-xs"
                          />
                          {item.embedUrl && (
                            <span className="absolute bottom-0.5 right-0.5 bg-black/75 text-white rounded-xs p-0.5 pointer-events-none">
                              <Video size={10} />
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
}
