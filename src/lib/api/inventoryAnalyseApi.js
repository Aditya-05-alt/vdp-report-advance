import { ALL_DEALER_ID } from '@/lib/dashboard/allDealers';
import { normalizeInventoryMultiFilters } from '@/lib/inventory/inventoryReportFilters';
import { normalizeInventoryReportDate } from '@/lib/inventory/inventoryReportPrefs';

function appendList(qs, key, values) {
  for (const value of values || []) {
    if (value) qs.append(key, value);
  }
}

/**
 * Fetch Inventory Analysis report (hoot + scrap daily tables) via server API.
 */
export async function fetchInventoryAnalyseReport({
  clientId,
  reportDate,
  filters,
} = {}) {
  const qs = new URLSearchParams();
  qs.set('date', normalizeInventoryReportDate(reportDate));

  const id = String(clientId || '').trim();
  if (id && id !== ALL_DEALER_ID) qs.set('clientId', id);

  const f = normalizeInventoryMultiFilters(filters);
  appendList(qs, 'make', f.make);
  appendList(qs, 'model', f.model);
  appendList(qs, 'type', f.type);
  appendList(qs, 'location', f.location);
  appendList(qs, 'year', f.year);
  appendList(qs, 'condition', f.condition);

  const res = await fetch(`/api/dashboard/inventory-analyse?${qs}`, {
    credentials: 'same-origin',
    cache: 'no-store',
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json.error || `Inventory analysis failed (${res.status})`);
  }
  return json;
}
