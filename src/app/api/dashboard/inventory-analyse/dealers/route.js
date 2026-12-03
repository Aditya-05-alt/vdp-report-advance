import { NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase/serviceRole';

/** Active dealers for Inventory Analysis client picker. */
export async function GET() {
  const supabase = createServiceRoleClient();
  if (!supabase) {
    return NextResponse.json(
      { error: 'SUPABASE_SERVICE_ROLE_KEY is not configured on the server' },
      { status: 503 },
    );
  }

  const { data, error } = await supabase
    .from('smart_hoot_config')
    .select('id, customer_name, ga4_customer_id')
    .eq('is_active', true)
    .order('customer_name', { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const dealers = (data || [])
    .map((row) => ({
      id: String(row.ga4_customer_id || '').trim(),
      name: row.customer_name || 'Unnamed',
    }))
    .filter((d) => d.id);

  return NextResponse.json(
    { dealers },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
