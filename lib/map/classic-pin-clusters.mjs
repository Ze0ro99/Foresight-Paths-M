import { AFRICA_COUNTRY_BOUNDARIES } from '../africa-country-boundaries.mjs';

/**
 * Phase 29d — classic/scenario map labels.
 *
 * Previously every classic pin rendered a wide text box (up to 46vw on
 * a phone), so a handful of events covered the whole map with clipped,
 * overlapping, English boxes. Now pins are small dots, nearby pins are
 * clustered into one counted dot, and the text label appears only for
 * the pin the user actually tapped (selected). Country names that the
 * repository already carries in Arabic are shown in Arabic.
 */

const ARABIC_PLACE_NAMES = new Map(
  AFRICA_COUNTRY_BOUNDARIES.map((country) => [country.nameEn, country.nameAr]),
);

/** Localize a place/country label when the repository knows the name. */
export function localizePlaceLabel(name, locale) {
  const text = String(name || '').trim();
  if (locale !== 'ar' || !text) return text;
  return ARABIC_PLACE_NAMES.get(text) || text;
}

/**
 * Group pins whose true positions fall into the same grid cell of the
 * classic 1200x580 map space. Cell size grows as the user zooms out
 * (viewBox wider) so clusters stay roughly one thumb apart on screen.
 *
 * @param {Array<{trueX:number,trueY:number}>} pins
 * @param {number} viewBoxWidth current classic viewBox width
 * @returns {Array<{key:string,x:number,y:number,pins:Array}>}
 */
export function clusterClassicPins(pins, viewBoxWidth = 1200) {
  const cell = Math.max(28, Math.min(96, viewBoxWidth / 14));
  const groups = new Map();
  for (const pin of pins) {
    const key = Math.floor(pin.trueX / cell) + ':' + Math.floor(pin.trueY / cell);
    const group = groups.get(key);
    if (group) group.pins.push(pin);
    else groups.set(key, { key, pins: [pin] });
  }
  return [...groups.values()].map((group) => ({
    key: group.key,
    x: group.pins.reduce((sum, pin) => sum + pin.trueX, 0) / group.pins.length,
    y: group.pins.reduce((sum, pin) => sum + pin.trueY, 0) / group.pins.length,
    pins: group.pins,
  }));
}
