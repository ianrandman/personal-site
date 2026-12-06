import { Control } from 'ol/control';

interface ControlOptions {
  target?: HTMLElement | string;
  parentFn: () => void;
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
  element.className = `${className} ol-unselectable ol-control`;
  element.appendChild(button);

  const control = new Control({
    element,
    target: options.target,
  });

  button.addEventListener('click', () => options.parentFn(), false);
  return control;
}

export function createSatelliteControl(parentFn: () => void) {
  return createToggleControl(
    'satellite-toggle',
    String.fromCodePoint(0x1f6f0, 0xfe0f),
    'Toggle Satellite View',
    { parentFn },
  );
}

export function createBikeOverlayControl(parentFn: () => void) {
  return createToggleControl('bike-overlay-toggle', '&#x1f6b2;', 'Toggle Bike Overlay', {
    parentFn,
  });
}

export function createFullscreenControl(parentFn: () => void) {
  return createToggleControl('fullscreen-toggle', '&#x2922;', 'Toggle Fullscreen', { parentFn });
}

export function createPhotosControl(parentFn: () => void) {
  return createToggleControl('photos-toggle', '&#x1F4F7;', 'Toggle Photos on Map', { parentFn });
}
