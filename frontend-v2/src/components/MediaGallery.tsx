import { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import Hls from 'hls.js';
import { ChevronLeft, ChevronRight, Maximize2, Minimize2, Pause, Play, Video, X } from 'lucide-react';

export interface MediaItem {
  original: string;
  thumbnail: string;
  embedUrl?: string;
}

export interface MediaGalleryHandle {
  openFullscreenAt: (index: number) => void;
  goTo: (index: number) => void;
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
      poster={poster}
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

const SNAP_TRANSITION = 'transform 300ms cubic-bezier(0.22, 1, 0.36, 1)';

export default function MediaGallery({
  items,
  variant = 'default',
  initialIndex = 0,
  onIndexChange,
  ref,
}: {
  items: MediaItem[];
  variant?: 'default' | 'map-card';
  initialIndex?: number;
  onIndexChange?: (index: number) => void;
  ref?: React.Ref<MediaGalleryHandle>;
}) {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [fullscreen, setFullscreen] = useState(false);
  const [showHud, setShowHud] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [zoomScale, setZoomScale] = useState(1);
  const [zoomPan, setZoomPan] = useState({ x: 0, y: 0 });
  const [isPinching, setIsPinching] = useState(false);
  const [inlineZoomScale, setInlineZoomScale] = useState(1);
  const [inlineZoomPan, setInlineZoomPan] = useState({ x: 0, y: 0 });
  const [isInlinePinching, setIsInlinePinching] = useState(false);
  const [isInlineSettling, setIsInlineSettling] = useState(false);
  const inlineSettleTimerRef = useRef<number | null>(null);

  const inlineThumbRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const fsThumbRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const lightboxRef = useRef<HTMLDivElement | null>(null);
  const inlineStageRef = useRef<HTMLDivElement | null>(null);
  const inlineTrackRef = useRef<HTMLDivElement | null>(null);
  const fsTrackRef = useRef<HTMLDivElement | null>(null);
  const skipNextSyncTransitionRef = useRef(false);
  const lastTapTimeRef = useRef(0);
  const wheelCooldownRef = useRef(0);

  const pinchRef = useRef<{
    startDist: number;
    startScale: number;
    startPan: { x: number; y: number };
    startMidX: number;
    startMidY: number;
    rectCenterX: number;
    rectCenterY: number;
    lastPanX: number;
    lastPanY: number;
    mode: 'pinch' | 'pan' | null;
  } | null>(null);

  const touchRef = useRef<{
    startX: number;
    startY: number;
    lastX: number;
    lastTime: number;
    prevX: number;
    prevTime: number;
    width: number;
    axis: 'x' | 'y' | null;
    lastOffsetX: number;
  } | null>(null);

  const resetZoom = useCallback(() => {
    setZoomScale(1);
    setZoomPan({ x: 0, y: 0 });
  }, []);

  const selectIndex = useCallback(
    (nextIdx: number) => {
      setCurrentIndex(nextIdx);
      onIndexChange?.(nextIdx);
    },
    [onIndexChange],
  );

  const prev = useCallback(() => {
    resetZoom();
    const nextIdx = currentIndex > 0 ? currentIndex - 1 : items.length - 1;
    selectIndex(nextIdx);
  }, [items.length, resetZoom, currentIndex, selectIndex]);

  const next = useCallback(() => {
    resetZoom();
    const nextIdx = currentIndex < items.length - 1 ? currentIndex + 1 : 0;
    selectIndex(nextIdx);
  }, [items.length, resetZoom, currentIndex, selectIndex]);

  const enterFullscreen = useCallback(() => {
    resetZoom();
    setShowHud(true);
    setFullscreen(true);
    if (!window.history.state?.galleryFullscreen) {
      window.history.pushState({ ...window.history.state, galleryFullscreen: true }, '');
    }
  }, [resetZoom]);

  useImperativeHandle(
    ref,
    () => ({
      openFullscreenAt: (index: number) => {
        if (index < 0 || index >= items.length) return;
        resetZoom();
        selectIndex(index);
        setShowHud(true);
        setFullscreen(true);
        if (!window.history.state?.galleryFullscreen) {
          window.history.pushState({ ...window.history.state, galleryFullscreen: true }, '');
        }
      },
      goTo: (index: number) => {
        if (index < 0 || index >= items.length) return;
        resetZoom();
        selectIndex(index);
      },
    }),
    [items.length, resetZoom, selectIndex],
  );

  const exitFullscreen = useCallback(() => {
    resetZoom();
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    setFullscreen(false);
    if (window.history.state?.galleryFullscreen) {
      window.history.back();
    }
  }, [resetZoom]);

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

  useEffect(() => {
    if (!playing || items.length <= 1) return undefined;
    const timer = window.setInterval(next, 3500);
    return () => window.clearInterval(timer);
  }, [playing, items.length, next]);

  useEffect(() => {
    const scrollStripToCenter = (thumb: HTMLButtonElement | null) => {
      const strip = thumb?.parentElement;
      if (!thumb || !strip) return;
      const left = thumb.offsetLeft - strip.clientWidth / 2 + thumb.clientWidth / 2;
      strip.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
    };

    scrollStripToCenter(inlineThumbRefs.current[currentIndex] ?? null);
    scrollStripToCenter(fsThumbRefs.current[currentIndex] ?? null);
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

  // Mouse wheel horizontal tilt on the image stage advances slides (without trapping focus/vertical scroll)
  useEffect(() => {
    const elements = [inlineStageRef.current, lightboxRef.current].filter(
      (el): el is HTMLDivElement => el !== null,
    );
    if (elements.length === 0 || items.length <= 1) return undefined;

    const onWheel = (e: WheelEvent) => {
      // Only intercept clear horizontal wheel tilts; never block vertical page scrolling or pinch (ctrlKey)
      if (e.ctrlKey || Math.abs(e.deltaX) <= Math.abs(e.deltaY) || Math.abs(e.deltaX) < 15) {
        return;
      }
      e.preventDefault();
      const now = performance.now();
      if (now - wheelCooldownRef.current < 280) return;
      wheelCooldownRef.current = now;

      if (e.deltaX > 0) next();
      else prev();
    };

    elements.forEach((el) => el.addEventListener('wheel', onWheel, { passive: false }));
    return () => {
      elements.forEach((el) => el.removeEventListener('wheel', onWheel));
    };
  }, [fullscreen, items.length, next, prev]);

  // Prevent browser page-zoom on Samsung Internet / mobile browsers during 2-finger pinch
  useEffect(() => {
    const el = inlineStageRef.current;
    if (!el) return undefined;
    const preventPinchZoom = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        e.preventDefault();
      }
    };
    el.addEventListener('touchstart', preventPinchZoom, { passive: false });
    el.addEventListener('touchmove', preventPinchZoom, { passive: false });
    return () => {
      el.removeEventListener('touchstart', preventPinchZoom);
      el.removeEventListener('touchmove', preventPinchZoom);
    };
  }, []);

  // Keep track transform synced when currentIndex changes via buttons/thumbnails/keys
  useEffect(() => {
    if (skipNextSyncTransitionRef.current) {
      skipNextSyncTransitionRef.current = false;
      return;
    }
    if (inlineTrackRef.current) {
      inlineTrackRef.current.style.transition = SNAP_TRANSITION;
      inlineTrackRef.current.style.transform = `translate3d(${-currentIndex * 100}%, 0, 0)`;
    }
    if (fsTrackRef.current) {
      fsTrackRef.current.style.transition = SNAP_TRANSITION;
      fsTrackRef.current.style.transform = `translate3d(${-currentIndex * 100}%, 0, 0)`;
    }
  }, [currentIndex, fullscreen]);

  if (items.length === 0) return null;

  const handleTouchStart = (
    e: React.TouchEvent<HTMLDivElement>,
    track: HTMLDivElement | null,
    isFs: boolean,
  ) => {
    if (e.touches.length === 2) {
      const [t0, t1] = [e.touches[0], e.touches[1]];
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      const rect = e.currentTarget.getBoundingClientRect();
      const rectCenterX = rect.left + rect.width / 2;
      const rectCenterY = rect.top + rect.height / 2;
      const midX = (t0.clientX + t1.clientX) / 2 - rectCenterX;
      const midY = (t0.clientY + t1.clientY) / 2 - rectCenterY;
      touchRef.current = null;
      if (isFs) {
        setIsPinching(true);
      } else {
        if (inlineSettleTimerRef.current) {
          window.clearTimeout(inlineSettleTimerRef.current);
          inlineSettleTimerRef.current = null;
        }
        setIsInlineSettling(false);
        setIsInlinePinching(true);
      }
      pinchRef.current = {
        startDist: Math.max(1, dist),
        startScale: isFs ? zoomScale : inlineZoomScale,
        startPan: isFs ? { ...zoomPan } : { ...inlineZoomPan },
        startMidX: midX,
        startMidY: midY,
        rectCenterX,
        rectCenterY,
        lastPanX: midX,
        lastPanY: midY,
        mode: 'pinch',
      };
      return;
    }

    const t = e.touches[0];
    if (!t) return;

    if (isFs && zoomScale > 1) {
      touchRef.current = null;
      setIsPinching(true);
      pinchRef.current = {
        startDist: 1,
        startScale: zoomScale,
        startPan: { ...zoomPan },
        startMidX: 0,
        startMidY: 0,
        rectCenterX: 0,
        rectCenterY: 0,
        lastPanX: t.clientX,
        lastPanY: t.clientY,
        mode: 'pan',
      };
      return;
    }

    const width = e.currentTarget.clientWidth || 360;
    const now = performance.now();
    touchRef.current = {
      startX: t.clientX,
      startY: t.clientY,
      lastX: t.clientX,
      lastTime: now,
      prevX: t.clientX,
      prevTime: now,
      width,
      axis: null,
      lastOffsetX: 0,
    };
    if (track) {
      track.style.transition = 'none';
    }
  };

  const handleTouchMove = (
    e: React.TouchEvent<HTMLDivElement>,
    track: HTMLDivElement | null,
    isFs: boolean,
  ) => {
    if (e.touches.length === 2 && pinchRef.current?.mode === 'pinch') {
      const [t0, t1] = [e.touches[0], e.touches[1]];
      const p = pinchRef.current;
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      const nextScale = Math.min(4, Math.max(1, p.startScale * (dist / p.startDist)));
      const curMidX = (t0.clientX + t1.clientX) / 2 - p.rectCenterX;
      const curMidY = (t0.clientY + t1.clientY) / 2 - p.rectCenterY;
      const ratio = nextScale / p.startScale;
      const nextPan =
        nextScale <= 1.02
          ? { x: 0, y: 0 }
          : {
              x: curMidX - (p.startMidX - p.startPan.x) * ratio,
              y: curMidY - (p.startMidY - p.startPan.y) * ratio,
            };

      if (isFs) {
        setZoomScale(nextScale);
        setZoomPan(nextPan);
      } else {
        setInlineZoomScale(nextScale);
        setInlineZoomPan(nextPan);
      }
      return;
    }

    if (isFs && pinchRef.current?.mode === 'pan' && e.touches.length === 1) {
      const t = e.touches[0];
      const dx = t.clientX - pinchRef.current.lastPanX;
      const dy = t.clientY - pinchRef.current.lastPanY;
      pinchRef.current.lastPanX = t.clientX;
      pinchRef.current.lastPanY = t.clientY;
      setZoomPan((p) => ({ x: p.x + dx, y: p.y + dy }));
      return;
    }

    const state = touchRef.current;
    const t = e.touches[0];
    if (!state || !t) return;

    const now = performance.now();
    if (now - state.lastTime > 12) {
      state.prevX = state.lastX;
      state.prevTime = state.lastTime;
      state.lastX = t.clientX;
      state.lastTime = now;
    }

    const dx = t.clientX - state.startX;
    const dy = t.clientY - state.startY;

    if (!state.axis && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
      state.axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
    }

    if (state.axis === 'x' && track) {
      const atStartEdge = currentIndex === 0 && dx > 0;
      const atEndEdge = currentIndex === items.length - 1 && dx < 0;
      const offset = atStartEdge || atEndEdge ? dx * 0.3 : dx;
      state.lastOffsetX = offset;
      track.style.transition = 'none';
      track.style.transform = `translate3d(${-currentIndex * state.width + offset}px, 0, 0)`;
    }
  };

  const handleTouchEnd = (
    e: React.TouchEvent<HTMLDivElement>,
    track: HTMLDivElement | null,
    allowSwipeDownClose: boolean,
  ) => {
    if (pinchRef.current) {
      if (e.touches.length === 0) {
        pinchRef.current = null;
        if (allowSwipeDownClose) {
          setIsPinching(false);
          if (zoomScale <= 1.05) {
            resetZoom();
          }
        } else {
          // Instagram-style: keep overflow-visible while springing back to 1x so it never clips mid-animation
          setIsInlinePinching(false);
          if (inlineZoomScale > 1.01) {
            setIsInlineSettling(true);
            inlineSettleTimerRef.current = window.setTimeout(() => {
              setIsInlineSettling(false);
              inlineSettleTimerRef.current = null;
            }, 260);
          }
          setInlineZoomScale(1);
          setInlineZoomPan({ x: 0, y: 0 });
        }
      }
      return;
    }

    const state = touchRef.current;
    const t = e.changedTouches[0];
    touchRef.current = null;

    if (!state || !t) return;

    // Double-tap to toggle zoom in fullscreen
    if (
      allowSwipeDownClose &&
      Math.abs(t.clientX - state.startX) < 10 &&
      Math.abs(t.clientY - state.startY) < 10
    ) {
      const now = performance.now();
      if (now - lastTapTimeRef.current < 280) {
        lastTapTimeRef.current = 0;
        if (zoomScale > 1) {
          resetZoom();
        } else {
          const rect = e.currentTarget.getBoundingClientRect();
          const tapX = t.clientX - (rect.left + rect.width / 2);
          const tapY = t.clientY - (rect.top + rect.height / 2);
          const targetScale = 2.5;
          setZoomScale(targetScale);
          setZoomPan({ x: tapX * (1 - targetScale), y: tapY * (1 - targetScale) });
        }
        return;
      }
      lastTapTimeRef.current = now;
    }

    const dx = t.clientX - state.startX;
    const dy = t.clientY - state.startY;

    // Instantaneous release velocity (px/ms) from the last ~80ms of movement
    const dt = Math.max(8, performance.now() - state.prevTime);
    const releaseVelocity = (t.clientX - state.prevX) / dt;
    const absVelocity = Math.abs(releaseVelocity);

    if (allowSwipeDownClose && state.axis === 'y' && dy > 90) {
      exitFullscreen();
      return;
    }

    let nextIdx = currentIndex;
    if (state.axis === 'x') {
      const threshold = state.width * 0.25;
      const flickLeft = releaseVelocity < -0.25 && dx < -15;
      const flickRight = releaseVelocity > 0.25 && dx > 15;

      if ((dx < -threshold || flickLeft) && currentIndex < items.length - 1) {
        nextIdx = currentIndex + 1;
      } else if ((dx > threshold || flickRight) && currentIndex > 0) {
        nextIdx = currentIndex - 1;
      }
    }

    if (track && state.axis === 'x') {
      const currentX = -currentIndex * state.width + state.lastOffsetX;
      const targetX = -nextIdx * state.width;
      const remainingPx = Math.abs(targetX - currentX);

      // Derive natural deceleration duration from remaining distance & release velocity
      const effectiveSpeed = Math.max(0.45, absVelocity * 0.85);
      const durationMs = Math.round(
        Math.min(440, Math.max(180, remainingPx / effectiveSpeed)),
      );
      const easing =
        absVelocity > 0.5
          ? 'cubic-bezier(0.16, 1, 0.3, 1)' // fast flick: strong initial momentum, gentle settle
          : 'cubic-bezier(0.25, 1, 0.5, 1)'; // gentle release: smooth ease-out

      track.style.transition = `transform ${durationMs}ms ${easing}`;
      void track.offsetWidth;
      track.style.transform = `translate3d(${targetX}px, 0, 0)`;

      const onEnd = () => {
        track.removeEventListener('transitionend', onEnd);
        track.style.transition = 'none';
        track.style.transform = `translate3d(${-nextIdx * 100}%, 0, 0)`;
      };
      track.addEventListener('transitionend', onEnd, { once: true });
    }

    if (nextIdx !== currentIndex) {
      skipNextSyncTransitionRef.current = true;
      resetZoom();
      selectIndex(nextIdx);
    }
  };

  const handleTouchCancel = (track: HTMLDivElement | null) => {
    touchRef.current = null;
    pinchRef.current = null;
    setIsPinching(false);
    setIsInlinePinching(false);
    setInlineZoomScale(1);
    setInlineZoomPan({ x: 0, y: 0 });
    if (track) {
      track.style.transition = SNAP_TRANSITION;
      track.style.transform = `translate3d(${-currentIndex * 100}%, 0, 0)`;
    }
  };

  const renderSlideTrack = (isFs: boolean, trackRef: React.RefObject<HTMLDivElement | null>) => {
    const inlineExpanded = !isFs && (isInlinePinching || isInlineSettling || inlineZoomScale > 1);
    return (
      <div
        ref={trackRef}
        className="flex w-full h-full items-center"
        style={{
          transform: `translate3d(${-currentIndex * 100}%, 0, 0)`,
          transition: SNAP_TRANSITION,
          willChange: 'transform',
        }}
      >
        {items.map((item, idx) => {
          const shouldRender = Math.abs(idx - currentIndex) <= 2;
          const isCurrent = idx === currentIndex;
          return (
            <div
              key={`${isFs ? 'fs' : 'in'}-slide-${idx}`}
              className={`w-full h-full shrink-0 flex items-center justify-center ${
                inlineExpanded && isCurrent ? 'overflow-visible relative z-[9999]' : 'overflow-hidden'
              } ${inlineExpanded && !isCurrent ? 'opacity-0 pointer-events-none' : ''}`}
            >
              {shouldRender ? (
                <div
                  className="w-full h-full flex items-center justify-center"
                  style={
                    isCurrent
                      ? isFs
                        ? {
                            transform: `translate3d(${zoomPan.x}px, ${zoomPan.y}px, 0) scale(${zoomScale})`,
                            transformOrigin: 'center center',
                            transition: isPinching ? 'none' : 'transform 160ms ease-out',
                          }
                        : {
                            transform: `translate3d(${inlineZoomPan.x}px, ${inlineZoomPan.y}px, 0) scale(${inlineZoomScale})`,
                            transformOrigin: 'center center',
                            transition: isInlinePinching
                              ? 'none'
                              : 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)',
                          }
                      : undefined
                  }
                >
                {item.embedUrl ? (
                  <HlsVideoPlayer
                    src={item.embedUrl}
                    poster={item.original}
                    fullscreen={isFs}
                  />
                ) : (
                  <img
                    src={item.original}
                    alt=""
                    loading={idx === currentIndex ? 'eager' : 'lazy'}
                    draggable={false}
                    onClick={isFs ? undefined : enterFullscreen}
                    className={
                      isFs
                        ? 'w-full h-full object-contain block'
                        : variant === 'map-card' && !inlineExpanded
                          ? 'w-full h-full object-cover block cursor-zoom-in'
                          : 'w-full h-full object-contain block cursor-zoom-in'
                    }
                  />
                )}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
    );
  };

  const showInlineControls = !isInlinePinching && !isInlineSettling && inlineZoomScale <= 1;

  return (
    <>
      {(isInlinePinching || isInlineSettling) && (
        <div
          className={`fixed inset-0 z-[9990] pointer-events-none transition-opacity duration-200 ${
            inlineZoomScale > 1.02 ? 'bg-black/45 opacity-100' : 'bg-black/45 opacity-0'
          }`}
        />
      )}
      <div className="w-full select-none">
        <div
          ref={inlineStageRef}
          className={`gallery-stage relative w-full ${
            variant === 'map-card' ? 'h-40 sm:h-44 bg-[#141416]' : 'aspect-[4/3]'
          } ${!showInlineControls ? 'overflow-visible z-[9995]' : 'overflow-hidden'}`}
          style={{ touchAction: 'pan-y' }}
          onTouchStart={(e) => handleTouchStart(e, inlineTrackRef.current, false)}
          onTouchMove={(e) => handleTouchMove(e, inlineTrackRef.current, false)}
          onTouchEnd={(e) => handleTouchEnd(e, inlineTrackRef.current, false)}
          onTouchCancel={() => handleTouchCancel(inlineTrackRef.current)}
        >
          {renderSlideTrack(false, inlineTrackRef)}

          {items.length > 1 && showInlineControls && (
            <div
              className="gallery-counter-pill absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full text-xs font-medium text-white/95 backdrop-blur-xs pointer-events-none"
              style={{ letterSpacing: '0.04em' }}
            >
              {currentIndex + 1} / {items.length}
            </div>
          )}

          {showInlineControls && (
            <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
              {items.length > 1 && variant !== 'map-card' && (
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
          )}

          {items.length > 1 && showInlineControls && (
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
          <div
            className={`image-gallery-thumbnails ${
              variant === 'map-card' ? 'px-1.5 py-1.5 bg-white' : 'pt-2'
            }`}
          >
            {items.map((item, idx) => {
              const active = idx === currentIndex;
              return (
                <button
                  key={`${item.thumbnail}-${idx}`}
                  ref={(el) => {
                    inlineThumbRefs.current[idx] = el;
                  }}
                  type="button"
                  onClick={() => selectIndex(idx)}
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
                    style={{
                      height: variant === 'map-card' ? '44px' : '64px',
                      width: 'auto',
                      display: 'block',
                      borderRadius: '2px',
                    }}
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

      {fullscreen && (
        <div
          ref={lightboxRef}
          className="gallery-stage fixed inset-0 z-[10050] bg-black w-screen h-dvh select-none overflow-hidden"
          style={{ touchAction: 'none', overscrollBehavior: 'none' }}
          role="dialog"
          aria-modal="true"
          aria-label="Fullscreen media viewer"
          onClick={() => setShowHud((h) => !h)}
          onTouchStart={(e) => handleTouchStart(e, fsTrackRef.current, true)}
          onTouchMove={(e) => handleTouchMove(e, fsTrackRef.current, true)}
          onTouchEnd={(e) => handleTouchEnd(e, fsTrackRef.current, true)}
          onTouchCancel={() => handleTouchCancel(fsTrackRef.current)}
          onDoubleClick={(e) => {
            e.stopPropagation();
            if (zoomScale > 1) resetZoom();
            else setZoomScale(2.5);
          }}
          onWheel={(e) => {
            if (!e.ctrlKey) return;
            e.preventDefault();
            const delta = -e.deltaY * 0.01;
            setZoomScale((s) => {
              const nextS = Math.min(4, Math.max(1, s + delta));
              if (nextS <= 1.02) setZoomPan({ x: 0, y: 0 });
              return nextS;
            });
          }}
        >
          {renderSlideTrack(true, fsTrackRef)}

          {showHud && !isPinching && (
            <>
              <div
                className="absolute top-0 left-0 right-0 flex items-center justify-between px-4 py-2.5 bg-gradient-to-b from-black/75 to-transparent"
                onClick={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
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

              {items.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Previous slide"
                    onTouchStart={(e) => e.stopPropagation()}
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
                    onTouchStart={(e) => e.stopPropagation()}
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

              {items.length > 1 && (
                <div
                  className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/85 via-black/55 to-transparent pt-4 pb-2 px-3"
                  onClick={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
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
                          onClick={() => selectIndex(idx)}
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
