import { useCallback, useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { ChevronLeft, ChevronRight, Maximize2, Minimize2, Pause, Play } from 'lucide-react';

export interface MediaItem {
  original: string;
  thumbnail: string;
  embedUrl?: string;
}

function HlsVideoPlayer({ src, poster }: { src: string; poster: string }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    if (!started || !videoRef.current) return;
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
      <div className="relative w-full flex items-center justify-center">
        <img
          src={poster}
          alt="Video thumbnail"
          className="w-full max-h-[60vh] object-contain block"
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
      className="w-full max-h-[60vh] bg-black block"
    />
  );
}

export default function MediaGallery({ items }: { items: MediaItem[] }) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const [playing, setPlaying] = useState(false);
  const thumbRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    setCurrentIndex(0);
    setPlaying(false);
  }, [items]);

  const prev = useCallback(() => {
    setCurrentIndex((i) => (i > 0 ? i - 1 : items.length - 1));
  }, [items.length]);

  const next = useCallback(() => {
    setCurrentIndex((i) => (i < items.length - 1 ? i + 1 : 0));
  }, [items.length]);

  useEffect(() => {
    if (!playing || items.length <= 1) return undefined;
    const timer = window.setInterval(next, 3000);
    return () => window.clearInterval(timer);
  }, [playing, items.length, next]);

  useEffect(() => {
    const activeThumb = thumbRefs.current[currentIndex];
    if (activeThumb) {
      activeThumb.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
  }, [currentIndex]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'ArrowLeft') prev();
      else if (e.key === 'ArrowRight') next();
      else if (e.key === 'Escape' && fullscreen) setFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [prev, next, fullscreen]);

  if (items.length === 0) return null;
  const current = items[currentIndex] || items[0];

  return (
    <div
      className={
        fullscreen ? 'divFixedClass flex flex-col justify-between p-4' : 'w-full select-none'
      }
    >
      <div
        className={`relative flex items-center justify-center overflow-hidden ${
          fullscreen ? 'flex-1 bg-black' : 'bg-[#f8f8f8]'
        }`}
        onTouchStart={(e) => {
          touchStartX.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          if (touchStartX.current === null) return;
          const delta = (e.changedTouches[0]?.clientX ?? 0) - touchStartX.current;
          touchStartX.current = null;
          if (Math.abs(delta) > 40) {
            if (delta > 0) prev();
            else next();
          }
        }}
      >
        {current.embedUrl ? (
          <HlsVideoPlayer
            key={`${currentIndex}-${current.embedUrl}`}
            src={current.embedUrl}
            poster={current.original}
          />
        ) : (
          <img
            src={current.original}
            alt=""
            loading="lazy"
            className={
              fullscreen
                ? 'max-h-[calc(100vh-130px)] w-auto max-w-full object-contain block'
                : 'w-full max-h-[60vh] object-contain block'
            }
          />
        )}

        {items.length > 1 && (
          <>
            <button
              type="button"
              aria-label="Previous slide"
              onClick={prev}
              className="gallery-icon-btn left-2 top-1/2 -translate-y-1/2"
            >
              <ChevronLeft size={32} />
            </button>
            <button
              type="button"
              aria-label="Next slide"
              onClick={next}
              className="gallery-icon-btn right-2 top-1/2 -translate-y-1/2"
            >
              <ChevronRight size={32} />
            </button>
          </>
        )}

        <div className="absolute top-0 right-0 flex items-center gap-1 p-2">
          {items.length > 1 && (
            <button
              type="button"
              aria-label={playing ? 'Pause slideshow' : 'Play slideshow'}
              onClick={() => setPlaying((p) => !p)}
              className="gallery-icon-btn !static"
            >
              {playing ? <Pause size={20} /> : <Play size={20} />}
            </button>
          )}
          <button
            type="button"
            aria-label={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            onClick={() => setFullscreen((f) => !f)}
            className="gallery-icon-btn !static"
          >
            {fullscreen ? <Minimize2 size={20} /> : <Maximize2 size={20} />}
          </button>
        </div>
      </div>

      {/* Uniform 69px height, aspect-ratio preserved, no letterboxing, visible horizontal scrollbar */}
      <div className="image-gallery-thumbnails">
        {items.map((item, idx) => (
          <button
            key={`${item.thumbnail}-${idx}`}
            ref={(el) => {
              thumbRefs.current[idx] = el;
            }}
            type="button"
            onClick={() => setCurrentIndex(idx)}
            className="gallery-thumb-btn"
            style={{
              border: idx === currentIndex ? '4px solid #337ab7' : '4px solid transparent',
            }}
          >
            <img
              src={item.thumbnail}
              alt=""
              loading="lazy"
              style={{ height: '69px', width: 'auto', display: 'block' }}
            />
          </button>
        ))}
      </div>
    </div>
  );
}
