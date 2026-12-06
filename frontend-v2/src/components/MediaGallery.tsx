import { useCallback, useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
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
      <div className="relative w-full h-full flex items-center justify-center">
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
  const [playing, setPlaying] = useState(false);
  const thumbRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const touchStartX = useRef<number | null>(null);

  const prev = useCallback(() => {
    setCurrentIndex((i) => (i > 0 ? i - 1 : items.length - 1));
  }, [items.length]);

  const next = useCallback(() => {
    setCurrentIndex((i) => (i < items.length - 1 ? i + 1 : 0));
  }, [items.length]);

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
      else if (e.key === 'Escape' && fullscreen) setFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [prev, next, fullscreen]);

  if (items.length === 0) return null;
  const current = items[currentIndex] || items[0];

  const renderStage = (isFs: boolean) => (
    <div
      className={
        isFs
          ? 'relative flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden'
          : 'relative w-full bg-[#141416] border border-black/15 rounded-xs flex items-center justify-center overflow-hidden group'
      }
      style={isFs ? undefined : { height: 'clamp(320px, 56vh, 540px)' }}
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
          fullscreen={isFs}
        />
      ) : (
        <img
          src={current.original}
          alt=""
          loading="lazy"
          className="max-w-full max-h-full object-contain block select-none"
        />
      )}

      {/* Counter pill */}
      <div
        className="absolute top-3 left-3 px-2.5 py-1 rounded-full text-xs font-medium text-white/90 bg-black/55 backdrop-blur-xs pointer-events-none"
        style={{ letterSpacing: '0.04em' }}
      >
        {currentIndex + 1} / {items.length}
      </div>

      {/* Top-right controls */}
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
          aria-label={isFs ? 'Exit fullscreen' : 'Open fullscreen'}
          onClick={() => setFullscreen((f) => !f)}
          className="gallery-pill-btn"
        >
          {isFs ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
        </button>
        {isFs && (
          <button
            type="button"
            aria-label="Close lightbox"
            onClick={() => setFullscreen(false)}
            className="gallery-pill-btn"
          >
            <X size={16} />
          </button>
        )}
      </div>

      {/* Prev / Next arrows */}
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
  );

  const renderThumbnails = (isFs: boolean) => (
    <div
      className={`image-gallery-thumbnails ${isFs ? 'justify-start sm:justify-center pt-3' : 'pt-2'}`}
    >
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
  );

  return (
    <>
      <div className="w-full select-none">
        {renderStage(false)}
        {items.length > 1 && renderThumbnails(false)}
      </div>

      {fullscreen && (
        <div
          className="fixed inset-0 z-[10050] bg-black/95 flex flex-col p-3 sm:p-5 select-none"
          role="dialog"
          aria-modal="true"
          aria-label="Media lightbox"
        >
          {renderStage(true)}
          {items.length > 1 && renderThumbnails(true)}
        </div>
      )}
    </>
  );
}
