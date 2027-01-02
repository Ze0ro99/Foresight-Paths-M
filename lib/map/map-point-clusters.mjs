/**
 * Each low-zoom cluster source receives features of exactly one kind.
 */
export const MAP_POINT_CLUSTER_GROUPS = [
  { id: 'events', kinds: ['event'], color: '#FB7185' },
  { id: 'signals', kinds: ['signal'], color: '#FBBF24' },
  { id: 'forecasts', kinds: ['forecast'], color: '#C084FC' },
  { id: 'aircraft', kinds: ['aircraft'], color: '#38BDF8' },
  { id: 'vessels', kinds: ['vessel'], color: '#2DD4BF' },
  { id: 'reported', kinds: ['reported'], color: '#F59E0B' },
  { id: 'verified', kinds: ['verified'], color: '#22D3EE' },
  { id: 'encrypted-nodes', kinds: ['encrypted_node'], color: '#A78BFA' },
  { id: 'chokepoints', kinds: ['chokepoint'], color: '#F97316' },
];

/**
 * @template {{properties?: {kind?: string}}} TFeature
 * @param {{features?: TFeature[]} | null | undefined} collection
 * @returns {Record<string, {type: 'FeatureCollection', features: TFeature[]}>}
 */
export function buildMapPointClusterCollections(collection) {
  const features = Array.isArray(collection?.features) ? collection.features : [];
  /** @type {Record<string, {type: 'FeatureCollection', features: TFeature[]}>} */
  const grouped = {};
  for (const group of MAP_POINT_CLUSTER_GROUPS) {
    grouped[group.id] = {
      type: 'FeatureCollection',
      features: features.filter((feature) => group.kinds.includes(feature?.properties?.kind)),
    };
  }
  return grouped;
}
