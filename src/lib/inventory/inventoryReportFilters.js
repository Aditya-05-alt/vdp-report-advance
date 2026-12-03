export const DEFAULT_INVENTORY_FILTERS = {
  year: 'All',
  condition: 'All',
  make: 'All',
  model: 'All',
  type: 'All',
  location: 'All',
};

export const INVENTORY_CONDITION_OPTIONS = [
  { value: 'All', label: 'All Conditions' },
  { value: 'Used + New', label: 'Used + New' },
  { value: 'Used', label: 'Used' },
  { value: 'New', label: 'New' },
];

const STATIC_YEARS = ['2026', '2025', '2024', '2023', '2022', '2021', '2020'];
const STATIC_MAKES = [
  'Harley-Davidson',
  'Honda',
  'Toyota',
  'Ford',
  'Polaris',
  'Yamaha',
];
const STATIC_MODELS = [
  'Sportster',
  'Road Glide',
  'Civic',
  'F-150',
  'Ranger',
  'CRF',
];
const STATIC_LOCATIONS = ['Main Lot', 'Remote Lot', 'Showroom'];

export const DEFAULT_INVENTORY_MULTI_FILTERS = {
  year: [],
  condition: [],
  make: [],
  model: [],
  type: [],
  location: [],
};

export const INVENTORY_MULTI_CONDITION_OPTIONS = [
  { value: 'Used', label: 'Used' },
  { value: 'New', label: 'New' },
];

function asFilterList(value) {
  if (Array.isArray(value)) {
    return value
      .map((v) => String(v || '').trim())
      .filter((v) => v && v !== 'All' && v !== 'Used + New');
  }
  const single = String(value || '').trim();
  if (!single || single === 'All' || single === 'Used + New') return [];
  return [single];
}

export function normalizeInventoryFilters(input) {
  return { ...DEFAULT_INVENTORY_FILTERS, ...(input || {}) };
}

/** Multi-select inventory analysis filters (empty array = All). */
export function normalizeInventoryMultiFilters(input) {
  const merged = { ...DEFAULT_INVENTORY_MULTI_FILTERS, ...(input || {}) };
  return {
    year: asFilterList(merged.year),
    condition: asFilterList(merged.condition),
    make: asFilterList(merged.make),
    model: asFilterList(merged.model),
    type: asFilterList(merged.type),
    location: asFilterList(merged.location),
  };
}

export function inventoryFiltersActive(filters) {
  const multi = normalizeInventoryMultiFilters(filters);
  if (
    multi.condition.length
    || multi.make.length
    || multi.model.length
    || multi.type.length
    || multi.location.length
    || multi.year.length
  ) {
    return true;
  }

  const f = normalizeInventoryFilters(filters);
  return (
    (f.condition !== 'All' && f.condition !== 'Used + New')
    || f.make !== 'All'
    || f.model !== 'All'
    || f.type !== 'All'
    || f.location !== 'All'
    || f.year !== 'All'
  );
}

export function toFilterOpts(values, allLabel) {
  return (values || ['All']).map((v) => ({
    value: v,
    label: v === 'All' ? allLabel : v,
  }));
}

/** Map inventory UI filters → get_inventory_report / breakdown RPC params. */
export function inventoryFiltersToRpcParams(filters) {
  const multi = normalizeInventoryMultiFilters(filters);
  const params = { p_condition: 'BOTH' };

  const years = multi.year
    .map((y) => parseInt(String(y), 10))
    .filter((y) => Number.isFinite(y) && y >= 1900 && y <= 2100);
  if (years.length) params.p_years = years;

  if (multi.make.length) params.p_makes = multi.make;
  if (multi.model.length) params.p_models = multi.model;
  if (multi.type.length) params.p_types = multi.type;
  if (multi.location.length) params.p_locations = multi.location;

  const conditions = multi.condition.map((c) => c.toLowerCase());
  const hasUsed = conditions.includes('used');
  const hasNew = conditions.includes('new');
  if (hasUsed && !hasNew) params.p_condition = 'USED';
  else if (hasNew && !hasUsed) params.p_condition = 'NEW';
  else params.p_condition = 'BOTH';

  return params;
}

export function buildInventoryFilterOptions(config = {}) {
  const typeList = config.types?.length ? config.types : [
    'Motorcycle',
    'ATV',
    'UTV',
    'Marine',
  ];

  return {
    years: ['All', ...STATIC_YEARS],
    makes: ['All', ...STATIC_MAKES],
    models: ['All', ...STATIC_MODELS],
    types: ['All', ...typeList],
    locations: ['All', ...STATIC_LOCATIONS],
  };
}

/** Map RPC filterOptions json → UI dropdown values (with leading All). */
export function filterOptionsFromRpc(rpcOptions) {
  if (!rpcOptions || typeof rpcOptions !== 'object') return null;

  const withAll = (values) => {
    const list = Array.isArray(values)
      ? values.map((v) => String(v)).filter(Boolean)
      : [];
    return ['All', ...list];
  };

  return {
    years: withAll(rpcOptions.years),
    makes: withAll(rpcOptions.makes),
    models: withAll(rpcOptions.models),
    types: withAll(rpcOptions.types),
    locations: withAll(rpcOptions.locations),
  };
}

export function mergeInventoryFilterOptions(rpcOptions, config = {}) {
  const fallback = buildInventoryFilterOptions(config);
  if (!rpcOptions) return fallback;

  const merge = (rpcList, fallbackList) => {
    const rpc = Array.isArray(rpcList) ? rpcList : [];
    if (rpc.length <= 1) return fallbackList;
    return rpc;
  };

  return {
    years: merge(rpcOptions.years, fallback.years),
    makes: merge(rpcOptions.makes, fallback.makes),
    models: merge(rpcOptions.models, fallback.models),
    types: merge(rpcOptions.types, fallback.types),
    locations: merge(rpcOptions.locations, fallback.locations),
  };
}
