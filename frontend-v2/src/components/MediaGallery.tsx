import { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { ChevronLeft, ChevronRight, Maximize2, Minimize2 } from 'lucide-react';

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
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = src;
      video.play().catch(() => {});
    }
  }, [started, src]);

  if (!started) {
    return (
      <div className="relative w-full flex items-center justify-center bg-black" style={{ minHeight: 360 }}>
        <img
          src={poster}
          alt="Video thumbnail"
          className="max-h-[520px] w-auto object-contain"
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
      className="w-full max-h-[520px] bg-black"
    />
  );
}

export default function MediaGallery({ items }: { items: MediaItem[] }) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const thumbRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    setCurrentIndex(0);
  }, [items]);

  useEffect(() => {
    const activeThumb = thumbRefs.current[currentIndex];
    if (activeThumb) {
      activeThumb.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
  }, [currentIndex]);

  if (items.length === 0) return null;
  const current = items[currentIndex] || items[0];

  const prev = () => setCurrentIndex((i) => (i > 0 ? i - 1 : items.length - 1));
  const next = () => setCurrentIndex((i) => (i < items.length - 1 ? i + 1 : 0));

  return (
    <div className={fullscreen ? 'divFixedClass flex flex-col justify-center p-4' : 'w-full'}>
      <div className="relative bg-black flex items-center justify-center overflow-hidden" style={{ minHeight: 360 }}>
        {current.embedUrl ? (
          <HlsVideoPlayer key={current.embedUrl} src={current.embedUrl} poster={current.original} />
        ) : (
          <img
            src={current.original}
            alt=""
            loading="lazy"
            className={fullscreen ? 'max-h-[82vh] w-auto object-contain' : 'max-h-[520px] w-auto object-contain'}
          />
        )}

        {items.length > 1 && (
          <>
            <button
              type="button"
              aria-label="Previous media"
              onClick={prev}
              className="absolute left-2 top-1/2 -translate-y-1/2 bg-black/50 hover:bg-black/75 text-white p-2 rounded-full border-0 cursor-pointer"
            >
              <ChevronLeft size={24} />
            </button>
            <button
              type="button"
              aria-label="Next media"
              onClick={next}
              className="absolute right-2 top-1/2 -translate-y-1/2 bg-black/50 hover:bg-black/75 text-white p-2 rounded-full border-0 cursor-pointer"
            >
              <ChevronRight size={24} />
            </button>
          </>
        )}

        <button
          type="button"
          aria-label={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
          onClick={() => setFullscreen((f) => !f)}
          className="absolute right-3 top-3 bg-black/50 hover:bg-black/75 text-white p-2 rounded border-0 cursor-pointer"
        >
          {fullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
        </button>
      </div>

      <div className="image-gallery-thumbnails">
        {items.map((item, idx) => (
          <button
            key={`${item.thumbnail}-${idx}`}
            ref={(el) => {
              thumbRefs.current[idx] = el;
            }}
            type="button"
            onClick={() => setCurrentIndex(idx)}
            style={{
              height: '69px',
              flex: '0 0 auto',
              padding: 0,
              border: idx === currentIndex ? '3px solid #2e59ba' : '3px solid transparent',
              background: 'transparent',
              cursor: 'pointer',
            }}
          >
            <img
              src={item.thumbnail}
              alt=""
              loading="lazy"
              style={{ height: '100%', width: 'auto', display: 'block', objectFit: 'cover' }}
            />
          </button>
        ))}
      </div>
    </div>
  );
}
