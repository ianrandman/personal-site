import MapBrowserEventType from 'ol/MapBrowserEventType';
import MapBrowserEvent from 'ol/MapBrowserEvent';
import { Interaction } from 'ol/interaction';

export interface DblClickDragZoomOptions {
  duration?: number;
  delta?: number;
  stopDown?: (handled: boolean) => boolean;
}

/**
 * Allows the user to zoom the map by double tap/click then drag up/down
 * with one finger/left mouse (preserving inertia & avoiding accidental zoom on double-pan).
 */
export default class DblClickDragZoom extends Interaction {
  private scaleDeltaByPixel_: number;
  private duration_: number;
  private handlingDownUpSequence_ = false;
  private handlingDoubleDownSequence_ = false;
  private trackedPointers_: Record<string, PointerEvent> = {};
  protected targetPointers: PointerEvent[] = [];
  private newEvent = false;
  private animating = false;
  private down_: MapBrowserEvent<PointerEvent> | null = null;
  private lastDistance_: number | undefined;
  private lastScaleDelta_ = 0;

  constructor(opt_options: DblClickDragZoomOptions = {}) {
    super();

    if (opt_options.stopDown) {
      this.stopDown = opt_options.stopDown;
    }

    this.scaleDeltaByPixel_ = opt_options.delta ?? 0.003;
    this.duration_ = opt_options.duration ?? 250;
  }

  stopDown(handled: boolean): boolean {
    return handled;
  }

  handleEvent(mapBrowserEvent: MapBrowserEvent<PointerEvent>): boolean {
    if (!mapBrowserEvent.originalEvent) {
      return true;
    }

    let stopEvent = false;
    this.updateTrackedPointers_(mapBrowserEvent);

    if (this.handlingDownUpSequence_) {
      if (mapBrowserEvent.type === MapBrowserEventType.POINTERDRAG) {
        this.newEvent = true;
        this.handleDragEvent(mapBrowserEvent);
        mapBrowserEvent.originalEvent.preventDefault();
      } else if (mapBrowserEvent.type === MapBrowserEventType.POINTERUP) {
        this.handleUpEvent();
        this.handlingDownUpSequence_ = false;
      }
    } else if (mapBrowserEvent.type === MapBrowserEventType.POINTERDOWN) {
      this.newEvent = true;
      if (this.handlingDoubleDownSequence_) {
        this.handlingDoubleDownSequence_ = false;
        const handled = this.handleDownEvent(mapBrowserEvent);
        this.handlingDownUpSequence_ = handled;
        stopEvent = this.stopDown(handled);
      } else {
        stopEvent = this.stopDown(false);
        this.waitForDblTap();
      }
    } else if (mapBrowserEvent.type === MapBrowserEventType.POINTERDRAG) {
      this.endInteraction();
    }

    return !stopEvent;
  }

  private handleDragEvent(mapBrowserEvent: MapBrowserEvent<PointerEvent>) {
    if (this.animating || !this.down_ || !this.targetPointers[0]) {
      return;
    }

    let scaleDelta = 1.0;
    const touch0 = this.targetPointers[0];
    const touch1 = this.down_.originalEvent;
    const distance = touch1.clientY - touch0.clientY;

    if (this.lastDistance_ !== undefined) {
      scaleDelta = 1 - (this.lastDistance_ - distance) * this.scaleDeltaByPixel_;
    }

    this.lastDistance_ = distance;
    this.lastScaleDelta_ = scaleDelta;

    if (scaleDelta !== 1.0) {
      const map = mapBrowserEvent.map;
      const view = map.getView();
      const resolution = view.getResolution();
      if (resolution !== undefined) {
        view.setResolution(view.getConstrainedResolution(resolution * scaleDelta));
      }
    }
  }

  private handleDownEvent(mapBrowserEvent: MapBrowserEvent<PointerEvent>): boolean {
    if (this.targetPointers.length === 1) {
      const map = mapBrowserEvent.map;
      this.down_ = mapBrowserEvent;
      this.lastDistance_ = undefined;
      this.lastScaleDelta_ = 0;
      map.getView().beginInteraction();
      return true;
    }
    return false;
  }

  private handleUpEvent(): boolean {
    const map = this.getMap();
    if (!map) return false;
    const view = map.getView();
    const resolution = view.getResolution();

    if (resolution !== undefined && this.lastScaleDelta_ !== 0 && this.lastScaleDelta_ !== 1.0) {
      const targetResolution = view.getConstrainedResolution(
        resolution * Math.pow(this.lastScaleDelta_, 2),
      );
      if (targetResolution !== undefined) {
        this.animating = true;
        view.animate(
          {
            resolution: targetResolution,
            duration: this.duration_,
          },
          () => {
            this.animating = false;
            view.endInteraction();
          },
        );
        return false;
      }
    }

    view.endInteraction();
    return false;
  }

  private waitForDblTap() {
    this.handlingDoubleDownSequence_ = true;
    setTimeout(() => {
      this.handlingDoubleDownSequence_ = false;
    }, 300);
  }

  private endInteraction() {
    this.handlingDoubleDownSequence_ = false;
  }

  private updateTrackedPointers_(mapBrowserEvent: MapBrowserEvent<PointerEvent>) {
    if (this.isPointerDraggingEvent_(mapBrowserEvent)) {
      const event = mapBrowserEvent.originalEvent;
      const id = event.pointerId.toString();
      if (mapBrowserEvent.type === MapBrowserEventType.POINTERUP) {
        delete this.trackedPointers_[id];
      } else if (mapBrowserEvent.type === MapBrowserEventType.POINTERDOWN) {
        this.trackedPointers_[id] = event;
      } else if (id in this.trackedPointers_) {
        this.trackedPointers_[id] = event;
      }
      this.targetPointers = Object.values(this.trackedPointers_);
    }
  }

  private isPointerDraggingEvent_(mapBrowserEvent: MapBrowserEvent<PointerEvent>): boolean {
    const type = mapBrowserEvent.type;
    return (
      type === MapBrowserEventType.POINTERDOWN ||
      type === MapBrowserEventType.POINTERDRAG ||
      type === MapBrowserEventType.POINTERUP
    );
  }
}
