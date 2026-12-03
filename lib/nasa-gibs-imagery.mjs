/**
 * Public NASA Global Imagery Browse Services (GIBS) true-colour basemap layer.
 * Web Mercator EPSG:3857; MODIS Terra Corrected Reflectance True Color.
 * The time dimension uses GIBS' documented "default" value so the service
 * selects its current default/latest available scene. It is not a live feed.
 */
export const NASA_GIBS_IMAGERY = Object.freeze({
  product: 'MODIS_Terra_CorrectedReflectance_TrueColor',
  tileMatrixSet: 'GoogleMapsCompatible_Level9',
  tileSize: 256,
  minZoom: 1,
  maxZoom: 9,
  tileUrl:
    'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_CorrectedReflectance_TrueColor/default/default/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg',
  attribution:
    'NASA Global Imagery Browse Services (GIBS) · Terra/MODIS Corrected Reflectance True Color',
});
