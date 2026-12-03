import { NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase/serviceRole';
import { ALL_DEALER_ID } from '@/lib/dashboard/allDealers';
import { inventoryFiltersToRpcParams } from '@/lib/inventory/inventoryReportFilters';
import { normalizeInventoryReportDate } from '@/lib/inventory/inventoryReportPrefs';
import { normalizeInventoryReportResponse } from '@/lib/inventory/inventoryReportNormalize';
import { applyExactInventorySnapshotPolicy } from '@/lib/inventory/inventoryReport';

export const maxDuration = 60;

function resolveClientId(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed || trimmed === ALL_DEALER_ID) return null;
  return trimmed;
}

/**
 * Inventory Analysis feed from smart_hoot_inventory_daily + smart_scrap_inventory_daily
 * via get_inventory_report RPC (service role).
 */
export async function GET(request) {
  const supabase = createServiceRoleClient();
  if (!supabase) {
    return NextResponse.json(
      { error: 'SUPABASE_SERVICE_ROLE_KEY is not configured on the server' },
      { status: 503 },
    );
  }

  const { searchParams } = new URL(request.url);
  const reportDate = normalizeInventoryReportDate(
    searchParams.get('date') || searchParams.get('reportDate'),
  );
  const clientId = resolveClientId(searchParams.get('clientId'));
  const filters = {
    make: searchParams.getAll('make'),
    model: searchParams.getAll('model'),
    type: searchParams.getAll('type'),
    location: searchParams.getAll('location'),
    year: searchParams.getAll('year'),
    condition: searchParams.getAll('condition'),
  };

  try {
    const { data, error } = await supabase.rpc('get_inventory_report', {
      p_client_id: clientId,
      p_report_date: reportDate,
      ...inventoryFiltersToRpcParams(filters),
    });

    if (error) {
      return NextResponse.json(
        { error: error.message || 'Failed to fetch inventory report.' },
        { status: 500 },
      );
    }

    if (!data) {
      return NextResponse.json(
        { error: 'Inventory report returned no data.' },
        { status: 500 },
      );
    }

    const normalized = normalizeInventoryReportResponse(data, {
      clientId,
      reportDate,
      filters,
    });
    const report = applyExactInventorySnapshotPolicy(normalized, reportDate);

    return NextResponse.json(report, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || 'Inventory analysis failed.' },
      { status: 500 },
    );
  }
}
