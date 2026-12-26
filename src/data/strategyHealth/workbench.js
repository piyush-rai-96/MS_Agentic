// Step 3 (IA Recommended Results) rows for #STR-2857 and its clones.
//
// SAMPLE DATA: per-class discounts are illustrative; there is no optimizer behind this front end.

/** Break-even discount. Anything deeper on the live plan is "bleeding" margin. */
export const DISCOUNT_CAP = 45;

/** The price changes still to run; PCD 1 has already happened. */
export const OPEN_PCDS = ['PCD 2', 'PCD 3', 'PCD 4'];

export const CLASSES = [
  { id: 'puffer', product: 'Puffer Jackets', units: 4200, price: 129, pcd1: 55, live: [60, 70, 80], reopt: [55, 65, 70] },
  { id: 'parka', product: 'Parkas', units: 2650, price: 189, pcd1: 50, live: [55, 65, 75], reopt: [50, 55, 65] },
  { id: 'fleece', product: 'Fleece Jackets', units: 5100, price: 69, pcd1: 40, live: [40, 50, 60], reopt: [40, 45, 55] },
  { id: 'wool', product: 'Wool Coats', units: 1480, price: 219, pcd1: 30, live: [35, 40, 45], reopt: [30, 40, 45] },
  { id: 'shell', product: 'Rain Shells', units: 1900, price: 99, pcd1: 35, live: [40, 45, 50], reopt: [35, 45, 50] },
  { id: 'vest', product: 'Quilted Vests', units: 3300, price: 79, pcd1: 50, live: [55, 60, 70], reopt: [50, 55, 60] },
];

// How each clone's patch moves the re-optimized discounts.
const PATCH = {
  cap45: (d) => Math.min(d, DISCOUNT_CAP),
  split: (d) => d - 5,
  padgm: (d) => d - 10,
  baseline: (d) => d,
};

/**
 * Grid rows. A clone's Finalized starts equal to its IA Reco; the live strategy's Finalized is what
 * is running today, compared against the straight re-optimization.
 */
export function workbenchRows(scenario) {
  return CLASSES.map((c) => {
    const reco = scenario ? c.reopt.map(PATCH[scenario.id]) : c.reopt;
    return { ...c, reco, final: scenario ? reco : c.live };
  });
}
