# NASA satellite imagery layer

Foresight Paths provides an optional satellite raster overlay in the MapLibre view.

## Source and display

- Provider: NASA Global Imagery Browse Services (GIBS).
- Product: MODIS Terra Corrected Reflectance True Color.
- Service: public WMTS REST tiles in Web Mercator (EPSG:3857).
- Tile matrix set: GoogleMapsCompatible_Level9.
- Time dimension: GIBS `default`, which selects the service's default available period; this is not a live video stream.
- The layer is off by default and can be toggled by the user.
- The raster is inserted below vector-map labels and above the basemap, so place labels and Foresight event/evidence overlays remain visible.
- Attribution is rendered by MapLibre from the raster source metadata and repeated in the map's imagery status label.

## Limitations and correct use

MODIS true-colour imagery is a broad regional/global observation layer, not high-resolution commercial satellite tasking. Availability depends on satellite acquisition and processing. NASA documentation notes that imagery may not be present for a requested current date until acquisition and processing complete. The layer must not be described as a real-time feed, a continuous camera, or proof of an incident.

Treat the image as context. The evidence grade for a news/event record still comes from its primary source and independent cross-checks; visual proximity or an imagery tile does not establish causation, attribution, or the truth of an alert. For operational, legal, or safety-critical use, cross-check with the source product metadata and authoritative local data.

## Official documentation

- Access basics, WMTS REST pattern and time dimension: https://nasa-gibs.github.io/gibs-api-docs/access-basics/
- Map-library integration and tile-matrix guidance: https://nasa-gibs.github.io/gibs-api-docs/map-library-usage/
- Advanced topic: Web Mercator tile matrix sets: https://nasa-gibs.github.io/gibs-api-docs/access-advanced-topics/
- NASA GIBS overview: https://api.nasa.gov/#gibs

No API key is embedded or required for this public GIBS WMTS endpoint. NASA source attribution is retained, and no NASA endorsement is implied.
