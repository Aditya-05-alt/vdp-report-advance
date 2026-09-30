/**
 * All Dealers Make / Model / Type mix (Units × VDP views).
 * Uses get_all_dealers_inventory_mix_json_advance via /api/dashboard/all-dealers-inventory-mix.
 */

/**
 * @returns {Promise<Array<{ clientId: string, make: string, model: string, type: string, condition: string, units: number, vdp: number }>>}
 */
export async function fetchAllDealersInventoryMix({ from, to, clientIds = [], signal }) {
  if (typeof window === 'undefined') return [];
  if (!from || !to) return [];

  const res = await fetch('/api/dashboard/all-dealers-inventory-mix', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to, clientIds }),
    signal,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json.error || `Inventory mix request failed (${res.status})`);
  }

  return (json.data || []).map((row) => ({
    clientId: String(row.client_id || '').trim(),
    make: String(row.make || 'Unknown'),
    model: String(row.model || 'Unknown'),
    type: String(row.type || 'Unknown'),
    condition: String(row.condition || 'Unknown'),
    units: Math.round(Number(row.units) || 0),
    vdp: Math.round(Number(row.vdp) || 0),
  }));
}
