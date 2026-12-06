// Where a property's photo sits in the header on its Overview (Position photo). The header has a fixed shape: 3:2
// on a phone (at most 236 px tall) and the same up to 330 px tall on a computer, so it gets wider as the window does.
// The photo covers it (object-fit: cover), with the chosen point of the photo (x, y) at the same point of the header,
// zoomed in about that point (the photo-fit classes in globals.css). These say which part of the photo shows.

// x, y: the point, in % of the photo's width and height (0–100); zoom: 100–200 (%).
export type PhotoPlace = { x: number; y: number; zoom: number };
export const CENTRED: PhotoPlace = { x: 50, y: 50, zoom: 100 };

// The header's shape (width / height): on a phone; in the Position dialog's preview (a 1280 px window: about 976 × 330 px);
// and on the widest screen the dashed line allows for (1920 px, less the menu and the page's margins).
export const FRAMES = { phone: 3 / 2, preview: 3 / 1, widest: (1920 - 240 - 64) / 330 };

const whole = (value: number | null, min: number, max: number) => (value !== null && Number.isInteger(value) && value >= min && value <= max ? value : null);

// A saved place; the centre, not zoomed, for a photo never placed (or a value out of range).
export function photoPlace(x: number | null, y: number | null, zoom: number | null): PhotoPlace {
  const place = { x: whole(x, 0, 100), y: whole(y, 0, 100), zoom: whole(zoom, 100, 200) };
  return place.x === null || place.y === null || place.zoom === null ? CENTRED : { x: place.x, y: place.y, zoom: place.zoom };
}

// The part of a photo (photo: its width / height) a frame (frame: its width / height) shows, as fractions of the photo.
export function photoWindow(photo: number, frame: number, place: PhotoPlace) {
  const width = Math.min(1, frame / photo) / (place.zoom / 100);
  const height = Math.min(1, photo / frame) / (place.zoom / 100);
  return { left: (1 - width) * (place.x / 100), top: (1 - height) * (place.y / 100), width, height };
}

// What every screen shows (the dashed line): the phone shows the least of the width, the widest screen the least of
// the height, and each part shown is inside the larger ones, as they share the point.
export function safeWindow(photo: number, place: PhotoPlace) {
  const phone = photoWindow(photo, FRAMES.phone, place);
  const widest = photoWindow(photo, FRAMES.widest, place);
  return { left: phone.left, width: phone.width, top: widest.top, height: widest.height };
}

// The place after the photo is dragged in a frame by dx, dy (fractions of the frame's width and height): it follows
// the pointer, so dragging it right shows more of its left; it stops at the photo's edges.
export function dragPlace(place: PhotoPlace, photo: number, frame: number, dx: number, dy: number): PhotoPlace {
  const shown = photoWindow(photo, frame, place);
  const move = (at: number, delta: number, size: number) => (size >= 1 ? at : Math.min(100, Math.max(0, Math.round(at - ((delta * size) / (1 - size)) * 100))));
  return { ...place, x: move(place.x, dx, shown.width), y: move(place.y, dy, shown.height) };
}
