// Leaflet-Geoman is a classic plugin that extends the global `L`. Bundled ESM Leaflet does not create it,
// so expose it before the plugin is imported (ES modules evaluate imports in order).
import L from 'leaflet';

declare global {
  interface Window {
    L: typeof L;
  }
}

window.L = L;
