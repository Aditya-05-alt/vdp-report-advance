import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

export const maxDuration = 60;

/**
 * All Dealers Make / Model / Type mix (Units × VDP views).
 * RPC: get_all_dealers_inventory_mix_json_advance
 * Body: { from, to, clientIds?: string[] }
 */
export async function POST(request) {
  const body = await request.json().catch(() => ({}));
  const from = String(body.from || '').slice(0, 10);
  const to = String(body.to || '').slice(0, 10);
  const clientIds = (Array.isArray(body.clientIds) ? body.clientIds : [])
    .map((id) => String(id || '').trim())
    .filter(Boolean);

  if (!from || !to) {
    return NextResponse.json({ error: 'Missing from or to' }, { status: 400 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    return NextResponse.json(
      { error: 'SUPABASE_SERVICE_ROLE_KEY is not configured on the server' },
      { status: 503 }
    );
  }

  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await supabase.rpc(
    'get_all_dealers_inventory_mix_json_advance',
    {
      p_from: from,
      p_to: to,
      p_client_ids: clientIds.length ? clientIds : null,
    }
  );

  if (error) {
    console.error('[all-dealers-inventory-mix]', error.message);
    const hint = /does not exist|schema cache/i.test(error.message || '')
      ? ' Deploy get_all_dealers_inventory_mix_advance.sql in Supabase.'
      : '';
    return NextResponse.json({ error: error.message + hint }, { status: 500 });
  }

  return NextResponse.json({
    data: Array.isArray(data) ? data : [],
    source: 'inventory-mix',
  });
}
