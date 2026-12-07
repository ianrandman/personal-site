import { Control } from 'ol/control';

interface ControlOptions {
  target?: HTMLElement | string;
  parentFn: () => boolean | void;
  initiallyActive?: boolean;
}

function createToggleControl(
  className: string,
  htmlContent: string,
  title: string,
  options: ControlOptions,
) {
  const button = document.createElement('button');
  button.type = 'button';
  button.innerHTML = htmlContent;
  button.title = title;

  const element = document.createElement('div');
  element.className = `${className} ol-unselectable ol-control${options.initiallyActive ? ' is-active' : ''}`;
  element.appendChild(button);

  const control = new Control({
    element,
    target: options.target,
  });

  button.addEventListener(
    'click',
    () => {
      const active = options.parentFn();
      if (typeof active === 'boolean') {
        element.classList.toggle('is-active', active);
      }
    },
    false,
  );
  return control;
}

export function createSatelliteControl(parentFn: () => boolean | void) {
  return createToggleControl(
    'satellite-toggle',
    String.fromCodePoint(0x1f6f0, 0xfe0f),
    'Toggle Satellite View',
    { parentFn },
  );
}

export function createBikeOverlayControl(parentFn: () => boolean | void) {
  return createToggleControl('bike-overlay-toggle', '&#x1f6b2;', 'Toggle Bike Overlay', {
    parentFn,
  });
}

export function createFullscreenControl(parentFn: () => boolean | void) {
  return createToggleControl('fullscreen-toggle', '&#x2922;', 'Toggle Fullscreen', { parentFn });
}

export function createPhotosControl(parentFn: () => boolean | void) {
  return createToggleControl('photos-toggle', '&#x1F4F7;', 'Toggle Photos on Map', { parentFn });
}

export function createGestureToggleControl(
  parentFn: () => boolean | void,
  initiallyActive = false,
) {
  return createToggleControl(
    'gesture-toggle',
    '&#x270B;',
    'Toggle 1-Finger Map Pan (vs. Page Scroll)',
    { parentFn, initiallyActive },
  );
}
