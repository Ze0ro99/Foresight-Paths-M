const MAPLIBRE_CDN_URLS = [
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
  throw lastError ?? new Error("All MapLibre CDN sources failed.");
}

window.__foresightMapLibre = await loadMapLibreRuntime();
