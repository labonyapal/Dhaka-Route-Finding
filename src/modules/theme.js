const OPEN_STREET_MAP_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const OPEN_STREET_MAP_TILES = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

export const MAP_THEMES = {
  light: {
    url: OPEN_STREET_MAP_TILES,
    attribution: OPEN_STREET_MAP_ATTRIBUTION,
    className: 'map-tiles-light'
  },
  dark: {
    url: OPEN_STREET_MAP_TILES,
    attribution: OPEN_STREET_MAP_ATTRIBUTION,
    className: 'map-tiles-dark'
  }
};
