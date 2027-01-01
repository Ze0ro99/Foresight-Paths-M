// The pinned MapLibre build is vendored with the app (BSD-3-Clause,
// license header inside the file) so the vector map engine loads even
// when a CDN is slow, blocked, or unreachable from Pi Browser — a CDN
// failure used to drop the phone onto the gesture-less classic map.
// The pinned CDNs remain as fallbacks if the vendored copy fails.
const MAPLIBRE_CDN_URLS = [
  "/vendor/maplibre-gl-6.20.0.mjs",
  "https://unpkg.com/maplibre-gl@6.20.0/dist/maplibre-gl.mjs",
  "https://cdn.jsdelivr.net/npm/maplibre-gl@6.20.0/dist/maplibre-gl.mjs",
];

function importWithTimeout(url, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      reject(new Error("MapLibre CDN timed out: " + url));
    }, timeoutMs);
    import(url).then(
      (module) => {
        window.clearTimeout(timeout);
        resolve(module);
      },
      (error) => {
        window.clearTimeout(timeout);
        reject(error);
      },
    );
  });
}

async function loadMapLibreRuntime() {
  let lastError = null;
  for (const url of MAPLIBRE_CDN_URLS) {
    try {
      return await importWithTimeout(url, 6_500);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError ?? new Error("All MapLibre runtime sources failed.");
}

window.__foresightMapLibre = await loadMapLibreRuntime();
window.dispatchEvent(new Event("foresight-maplibre-ready"));
