import MapBrowserEventType from 'ol/MapBrowserEventType';
import MapBrowserEvent from 'ol/MapBrowserEvent';
import { Interaction } from 'ol/interaction';
import { easeOut } from 'ol/easing';

export interface DblClickDragZoomOptions {
  /** Animation duration (ms) for a pure double-tap zoom-in. Default 250. */
  duration?: number;
  /** Log-scale sensitivity per vertical pixel dragged. Default 0.008. */
  sensitivity?: number;
  /** Exponential decay constant (per ms) for release inertia. Default 0.0045. */
  decay?: number;
}

interface PendingTap {
  x: number;
  y: number;
  time: number;
}

interface VelocitySample {
  t: number;
  dLogRes: number;
}

const DOUBLE_TAP_MAX_DELAY_MS = 320;
const DOUBLE_TAP_MAX_DIST_PX = 40;
const TAP_MAX_MOVE_PX = 8;
const DRAG_ACTIVATION_PX = 4;
const VELOCITY_WINDOW_MS = 90;
const MIN_INERTIA_VELOCITY = 0.00035;
const STOP_INERTIA_VELOCITY = 0.00012;

/**
 * Google Maps-style double-tap/double-click + drag up/down to zoom with smooth
 * velocity-based release inertia, plus animated +1 zoom on a quick double-tap.
 */
export default class DblClickDragZoom extends Interaction {
  private readonly duration_: number;
  private readonly sensitivity_: number;
  private readonly decay_: number;

  private trackedPointers_: Record<string, PointerEvent> = {};
  private targetPointers_: PointerEvent[] = [];

  private firstTapCandidate_: PendingTap | null = null;
  private pendingSecondTap_: PendingTap | null = null;
  private pendingTimerId_: number | null = null;

  private gestureActive_ = false;
  private hasDragged_ = false;
  private startY_ = 0;
  private lastY_ = 0;
  private velocitySamples_: VelocitySample[] = [];
  private inertiaRafId_: number | null = null;

  constructor(options: DblClickDragZoomOptions = {}) {
    super();
    this.duration_ = options.duration ?? 250;
    this.sensitivity_ = options.sensitivity ?? 0.008;
    this.decay_ = options.decay ?? 0.0045;
  }

  /** True while the user is holding/dragging the 2nd tap or while awaiting a 2nd tap. */
  isGestureActive(): boolean {
    return this.gestureActive_;
  }

  disposeInternal() {
    this.clearPendingTap_();
    this.cancelInertia_();
    super.disposeInternal();
  }

  handleEvent(mapBrowserEvent: MapBrowserEvent<PointerEvent>): boolean {
    if (!mapBrowserEvent.originalEvent) {
      return true;
    }

    this.updateTrackedPointers_(mapBrowserEvent);
    const type = mapBrowserEvent.type;
    const orig = mapBrowserEvent.originalEvent;

    if (this.gestureActive_) {
      if (this.targetPointers_.length > 1) {
        // User added a second finger for pinch-zoom: yield cleanly.
        this.finishGesture_(false);
        return true;
      }

      if (type === MapBrowserEventType.POINTERDRAG) {
        this.handleZoomDrag_(orig.clientY);
        orig.preventDefault();
        return false;
      }

      if (type === MapBrowserEventType.POINTERUP || type === MapBrowserEventType.POINTERCANCEL) {
        this.handleZoomRelease_(mapBrowserEvent, type === MapBrowserEventType.POINTERCANCEL);
        return false;
      }

      return false;
    }

    if (type === MapBrowserEventType.POINTERDOWN) {
      this.cancelInertia_();

      if (this.targetPointers_.length > 1) {
        this.clearPendingTap_();
        this.firstTapCandidate_ = null;
        return true;
      }

      const now = performance.now();
      const pending = this.pendingSecondTap_;
      if (
        pending &&
        now - pending.time <= DOUBLE_TAP_MAX_DELAY_MS &&
        Math.hypot(orig.clientX - pending.x, orig.clientY - pending.y) <= DOUBLE_TAP_MAX_DIST_PX
      ) {
        this.clearPendingTap_();
        this.firstTapCandidate_ = null;
        this.beginZoomGesture_(orig.clientY);
        return false;
      }

      this.clearPendingTap_();
      this.firstTapCandidate_ = { x: orig.clientX, y: orig.clientY, time: now };
      return true;
    }

    if (type === MapBrowserEventType.POINTERDRAG) {
      if (
        this.firstTapCandidate_ &&
        Math.hypot(
          orig.clientX - this.firstTapCandidate_.x,
          orig.clientY - this.firstTapCandidate_.y,
        ) > TAP_MAX_MOVE_PX
      ) {
        this.firstTapCandidate_ = null;
      }
      return true;
    }

    if (type === MapBrowserEventType.POINTERUP) {
      const candidate = this.firstTapCandidate_;
      this.firstTapCandidate_ = null;
      const now = performance.now();
      if (
        candidate &&
        this.targetPointers_.length === 0 &&
        now - candidate.time <= DOUBLE_TAP_MAX_DELAY_MS
      ) {
        this.setPendingTap_({ x: orig.clientX, y: orig.clientY, time: now });
      }
      return true;
    }

    if (type === MapBrowserEventType.POINTERCANCEL) {
      this.firstTapCandidate_ = null;
      this.clearPendingTap_();
      return true;
    }

    return true;
  }

  private beginZoomGesture_(clientY: number) {
    const map = this.getMap();
    if (!map) return;
    this.gestureActive_ = true;
    this.hasDragged_ = false;
    this.startY_ = clientY;
    this.lastY_ = clientY;
    this.velocitySamples_ = [];
    this.setTargetDblTapClass_(true);
    map.getView().beginInteraction();
  }

  private handleZoomDrag_(clientY: number) {
    const map = this.getMap();
    if (!map) return;

    if (!this.hasDragged_) {
      if (Math.abs(clientY - this.startY_) < DRAG_ACTIVATION_PX) {
        return;
      }
      this.hasDragged_ = true;
      this.lastY_ = clientY;
      return;
    }

    const dy = clientY - this.lastY_;
    this.lastY_ = clientY;
    if (dy === 0) return;

    // Dragging down (dy > 0) decreases resolution (zooms in), matching Google Maps.
    const dLogRes = -dy * this.sensitivity_;
    const view = map.getView();
    const res = view.getResolution();
    if (res !== undefined) {
      view.setResolution(this.clampResolution_(res * Math.exp(dLogRes)));
    }

    const now = performance.now();
    this.velocitySamples_.push({ t: now, dLogRes });
    const cutoff = now - VELOCITY_WINDOW_MS;
    while (this.velocitySamples_.length > 0 && this.velocitySamples_[0].t < cutoff) {
      this.velocitySamples_.shift();
    }
  }

  private handleZoomRelease_(mapBrowserEvent: MapBrowserEvent<PointerEvent>, cancelled: boolean) {
    const map = this.getMap();
    if (!map) {
      this.finishGesture_(false);
      return;
    }
    const view = map.getView();

    if (cancelled) {
      this.finishGesture_(true);
      return;
    }

    if (!this.hasDragged_) {
      // Quick double-tap without drag -> smooth +1 zoom centered on tap coordinate.
      this.finishGesture_(false);
      const res = view.getResolution();
      if (res !== undefined) {
        const targetRes = this.clampResolution_(res / 2);
        view.animate(
          {
            resolution: targetRes,
            anchor: mapBrowserEvent.coordinate,
            duration: this.duration_,
            easing: easeOut,
          },
          () => {
            view.endInteraction();
          },
        );
      } else {
        view.endInteraction();
      }
      return;
    }

    const now = performance.now();
    const cutoff = now - VELOCITY_WINDOW_MS;
    const recent = this.velocitySamples_.filter((s) => s.t >= cutoff);
    this.finishGesture_(false);

    if (recent.length >= 2) {
      const span = Math.max(16, now - recent[0].t);
      const totalDLogRes = recent.reduce((sum, s) => sum + s.dLogRes, 0);
      let velocity = totalDLogRes / span;

      if (Math.abs(velocity) >= MIN_INERTIA_VELOCITY) {
        let prevTime = now;
        const step = (frameTime: number) => {
          const dt = Math.min(32, Math.max(1, frameTime - prevTime));
          prevTime = frameTime;

          const currentRes = view.getResolution();
          if (currentRes === undefined) {
            this.inertiaRafId_ = null;
            view.endInteraction();
            return;
          }

          const nextRes = this.clampResolution_(currentRes * Math.exp(velocity * dt));
          view.setResolution(nextRes);

          velocity *= Math.exp(-this.decay_ * dt);
          if (Math.abs(velocity) < STOP_INERTIA_VELOCITY || nextRes === currentRes) {
            this.inertiaRafId_ = null;
            view.endInteraction();
            return;
          }

          this.inertiaRafId_ = requestAnimationFrame(step);
        };

        this.inertiaRafId_ = requestAnimationFrame(step);
        return;
      }
    }

    view.endInteraction();
  }

  private finishGesture_(endViewInteraction: boolean) {
    this.gestureActive_ = false;
    this.hasDragged_ = false;
    this.velocitySamples_ = [];
    this.setTargetDblTapClass_(false);
    if (endViewInteraction) {
      this.getMap()?.getView().endInteraction();
    }
  }

  private clampResolution_(resolution: number): number {
    const view = this.getMap()?.getView();
    if (!view) return resolution;
    const minRes = view.getMinResolution();
    const maxRes = view.getMaxResolution();
    return Math.min(maxRes, Math.max(minRes, resolution));
  }

  private setPendingTap_(tap: PendingTap) {
    this.pendingSecondTap_ = tap;
    this.setTargetDblTapClass_(true);
    this.pendingTimerId_ = window.setTimeout(() => {
      this.pendingSecondTap_ = null;
      this.pendingTimerId_ = null;
      if (!this.gestureActive_) {
        this.setTargetDblTapClass_(false);
      }
    }, DOUBLE_TAP_MAX_DELAY_MS);
  }

  private clearPendingTap_() {
    this.pendingSecondTap_ = null;
    if (this.pendingTimerId_ !== null) {
      window.clearTimeout(this.pendingTimerId_);
      this.pendingTimerId_ = null;
    }
    if (!this.gestureActive_) {
      this.setTargetDblTapClass_(false);
    }
  }

  private setTargetDblTapClass_(active: boolean) {
    const target = this.getMap()?.getTargetElement();
    if (target) {
      target.classList.toggle('dbl-tap-active', active);
    }
  }

  private cancelInertia_() {
    if (this.inertiaRafId_ !== null) {
      cancelAnimationFrame(this.inertiaRafId_);
      this.inertiaRafId_ = null;
      this.getMap()?.getView().endInteraction();
    }
  }

  private updateTrackedPointers_(mapBrowserEvent: MapBrowserEvent<PointerEvent>) {
    const type = mapBrowserEvent.type;
    if (
      type !== MapBrowserEventType.POINTERDOWN &&
      type !== MapBrowserEventType.POINTERDRAG &&
      type !== MapBrowserEventType.POINTERUP &&
      type !== MapBrowserEventType.POINTERCANCEL
    ) {
      return;
    }

    const event = mapBrowserEvent.originalEvent;
    const id = event.pointerId.toString();
    if (type === MapBrowserEventType.POINTERUP || type === MapBrowserEventType.POINTERCANCEL) {
      delete this.trackedPointers_[id];
    } else if (type === MapBrowserEventType.POINTERDOWN) {
      this.trackedPointers_[id] = event;
    } else if (id in this.trackedPointers_) {
      this.trackedPointers_[id] = event;
    }
    this.targetPointers_ = Object.values(this.trackedPointers_);
  }
}
