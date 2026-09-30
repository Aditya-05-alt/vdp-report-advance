'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchAllDealersInventoryMix } from '@/lib/api/allDealerInventoryMix';
import {
  downloadInventoryMixPdf,
  downloadInventoryMixXlsx,
} from '@/lib/inventory/inventoryMixExport';
import { fmt } from '@/lib/vdp/aggregates';
import { Card, Seg, VdpMultiFilter } from './VdpUi';

const CONDITION_OPTS = [
  { value: 'all', label: 'All' },
  { value: 'New', label: 'New' },
  { value: 'Used', label: 'Used' },
];

/** Model groups by make + model so identical model names across makes stay separate. */
const TABLES = [
  { key: 'make', label: 'Make', groupKey: (r) => r.make },
  {
    key: 'model',
    label: 'Model',
    groupKey: (r) => `${r.make}\u0000${r.model}`,
    sub: (r) => r.make,
  },
  { key: 'type', label: 'Type', groupKey: (r) => r.type },
];

function vdpPerUnit(vdp, units) {
  const u = Number(units) || 0;
  return u > 0 ? (Number(vdp) || 0) / u : 0;
}

function fmtRatio(ratio, units) {
  return units > 0 ? fmt(Math.round(ratio)) : '—';
}

function uniqueSorted(rows, key) {
  return [...new Set(rows.map((r) => r[key]).filter(Boolean))].sort((a, b) =>
    String(a).localeCompare(String(b))
  );
}

function groupRows(rows, table) {
  const map = new Map();
  for (const r of rows) {
    const id = table.groupKey(r);
    const hit = map.get(id) || {
      id,
      name: r[table.key] || 'Unknown',
      sub: table.sub ? table.sub(r) : null,
      units: 0,
      vdp: 0,
    };
    hit.units += Number(r.units) || 0;
    hit.vdp += Number(r.vdp) || 0;
    map.set(id, hit);
  }
  return [...map.values()].map((g) => ({ ...g, ratio: vdpPerUnit(g.vdp, g.units) }));
}

const CONDITION_ORDER = { New: 0, Used: 1, Unknown: 2 };

/** Workbook rows: one per dealer × condition × make/model/type. */
function groupRowsByDealer(rows, table, dealerNamesById, sort) {
  const map = new Map();
  for (const r of rows) {
    const id = `${r.clientId}\u0000${r.condition}\u0000${table.groupKey(r)}`;
    const hit = map.get(id) || {
      id,
      dealer: dealerNamesById?.[r.clientId] || r.clientId || 'Unknown dealer',
      condition: r.condition || 'Unknown',
      name: r[table.key] || 'Unknown',
      sub: table.sub ? table.sub(r) : null,
      units: 0,
      vdp: 0,
    };
    hit.units += Number(r.units) || 0;
    hit.vdp += Number(r.vdp) || 0;
    map.set(id, hit);
  }
  const grouped = [...map.values()].map((g) => ({
    ...g,
    ratio: vdpPerUnit(g.vdp, g.units),
  }));
  const byMetric = sortGroups(grouped, sort);
  const rank = new Map(byMetric.map((g, i) => [g.id, i]));
  return byMetric.sort(
    (a, b) =>
      a.dealer.localeCompare(b.dealer) ||
      (CONDITION_ORDER[a.condition] ?? 9) - (CONDITION_ORDER[b.condition] ?? 9) ||
      rank.get(a.id) - rank.get(b.id)
  );
}

function sortGroups(groups, sort) {
  const { k, dir } = sort;
  return [...groups].sort((a, b) => {
    if (k === 'name') return String(a.name).localeCompare(String(b.name)) * dir;
    return ((Number(a[k]) || 0) - (Number(b[k]) || 0)) * dir;
  });
}

const DEFAULT_SORT = { k: 'vdp', dir: -1 };

function nextSort(prev, k, dir) {
  if (dir === 1 || dir === -1) return { k, dir };
  return { k, dir: prev.k === k ? -prev.dir : k === 'name' ? 1 : -1 };
}

function DownloadMenu({ disabled, busy, onPick }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => {
      if (!rootRef.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const pick = (kind) => {
    setOpen(false);
    onPick(kind);
  };

  return (
    <div className="vdp-mix-download" ref={rootRef}>
      <button
        type="button"
        className="ga4-count-export-btn vdp-export-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled || Boolean(busy)}
        onClick={() => setOpen((v) => !v)}
      >
        {busy ? `Preparing ${busy === 'pdf' ? 'PDF' : 'workbook'}…` : 'Download'}{' '}
        <span aria-hidden>{open ? '▴' : '▾'}</span>
      </button>
      {open ? (
        <div className="vdp-mix-download__menu" role="menu">
          <button type="button" role="menuitem" onClick={() => pick('xlsx')}>
            <strong>Workbook (.xlsx)</strong>
            <span>Make, Model and Type tabs · split by dealer and condition</span>
          </button>
          <button type="button" role="menuitem" onClick={() => pick('pdf')}>
            <strong>PDF</strong>
            <span>Each table on its own page</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}

function MixSortTh({ label, sortKey, sort, onSort, right }) {
  const active = sort.k === sortKey;
  const setDir = (e, dir) => {
    e.stopPropagation();
    onSort(sortKey, dir);
  };
  return (
    <th
      className={`${right ? 'right ' : ''}${active ? 'sorted ' : ''}vdp-th-sortable`}
      aria-sort={active ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}
      onClick={() => onSort(sortKey)}
    >
      <div className="vdp-col-sort">
        <span className="vdp-col-sort-label">{label}</span>
        <span className="vdp-col-sort-arrows" aria-hidden="true">
          <button
            type="button"
            tabIndex={-1}
            className={active && sort.dir === 1 ? 'active' : ''}
            onClick={(e) => setDir(e, 1)}
          >
            ▲
          </button>
          <button
            type="button"
            tabIndex={-1}
            className={active && sort.dir === -1 ? 'active' : ''}
            onClick={(e) => setDir(e, -1)}
          >
            ▼
          </button>
        </span>
      </div>
    </th>
  );
}

function MixColgroup() {
  return (
    <colgroup>
      <col className="vdp-mix-col-name" />
      <col className="vdp-mix-col-num" />
      <col className="vdp-mix-col-num" />
      <col className="vdp-mix-col-num" />
    </colgroup>
  );
}

function MixTable({ label, rows: sorted, totals, loading, sort, onSort }) {

  return (
    <div className="vdp-mix-table">
      <div className="vdp-mix-table__title">
        By {label}
        <span className="vdp-mix-table__count">
          {loading ? '…' : `${fmt(sorted.length)} ${sorted.length === 1 ? 'row' : 'rows'}`}
        </span>
      </div>
      <div className="vdp-mix-table__body">
        <table className="vdp-table vdp-mix-table__grid">
          <MixColgroup />
          <thead>
            <tr>
              <MixSortTh label={label} sortKey="name" sort={sort} onSort={onSort} />
              <MixSortTh label="Units" sortKey="units" sort={sort} onSort={onSort} right />
              <MixSortTh label="VDP" sortKey="vdp" sort={sort} onSort={onSort} right />
              <MixSortTh label="VDP/Units" sortKey="ratio" sort={sort} onSort={onSort} right />
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={4} className="vdp-mix-table__empty">Loading…</td>
              </tr>
            ) : !sorted.length ? (
              <tr>
                <td colSpan={4} className="vdp-mix-table__empty">
                  No rows match the filters.
                </td>
              </tr>
            ) : (
              sorted.map((r) => (
                <tr key={r.id}>
                  <td className="vdp-dealer-name">
                    <span className="vdp-mix-name">{r.name}</span>
                    {r.sub ? <span className="vdp-mix-sub">{r.sub}</span> : null}
                  </td>
                  <td className="right mono">{fmt(r.units)}</td>
                  <td className="right mono">{fmt(r.vdp)}</td>
                  <td className="right mono">{fmtRatio(r.ratio, r.units)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <table className="vdp-table vdp-mix-table__grid vdp-mix-table__foot">
        <MixColgroup />
        <tbody>
          <tr>
            <td>Total</td>
            <td className="right mono">{loading ? '…' : fmt(totals.units)}</td>
            <td className="right mono">{loading ? '…' : fmt(totals.vdp)}</td>
            <td className="right mono">
              {loading ? '…' : fmtRatio(totals.ratio, totals.units)}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export default function InventoryMixTables({
  from,
  to,
  clientIds,
  dealerNamesById,
  periodLabel,
}) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [condition, setCondition] = useState('all');
  const [makes, setMakes] = useState([]);
  const [models, setModels] = useState([]);
  const [types, setTypes] = useState([]);
  const [sorts, setSorts] = useState({
    make: DEFAULT_SORT,
    model: DEFAULT_SORT,
    type: DEFAULT_SORT,
  });
  const [exporting, setExporting] = useState(null);
  const [exportError, setExportError] = useState(null);

  const dealersReady = Array.isArray(clientIds);
  const clientKey = (clientIds || []).join(',');

  useEffect(() => {
    if (!from || !to || !dealersReady) {
      setRows([]);
      setLoading(!dealersReady);
      return undefined;
    }
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    fetchAllDealersInventoryMix({
      from,
      to,
      clientIds: clientKey ? clientKey.split(',') : [],
      signal: ctrl.signal,
    })
      .then((data) => {
        if (!ctrl.signal.aborted) setRows(data);
      })
      .catch((err) => {
        if (ctrl.signal.aborted) return;
        setRows([]);
        setError(err?.message || 'Failed to load inventory mix.');
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [from, to, clientKey, dealersReady]);

  const byCondition = useMemo(
    () => (condition === 'all' ? rows : rows.filter((r) => r.condition === condition)),
    [rows, condition]
  );

  const makeOptions = useMemo(() => uniqueSorted(byCondition, 'make'), [byCondition]);
  const modelOptions = useMemo(
    () =>
      uniqueSorted(
        makes.length ? byCondition.filter((r) => makes.includes(r.make)) : byCondition,
        'model'
      ),
    [byCondition, makes]
  );
  const typeOptions = useMemo(
    () =>
      uniqueSorted(
        byCondition.filter(
          (r) =>
            (!makes.length || makes.includes(r.make)) &&
            (!models.length || models.includes(r.model))
        ),
        'type'
      ),
    [byCondition, makes, models]
  );

  // Drop selections no longer available after a data reload.
  useEffect(() => {
    const keep = (sel, opts) => {
      const valid = new Set(opts);
      const next = sel.filter((v) => valid.has(v));
      return next.length === sel.length ? sel : next;
    };
    setMakes((prev) => keep(prev, makeOptions));
    setModels((prev) => keep(prev, modelOptions));
    setTypes((prev) => keep(prev, typeOptions));
  }, [makeOptions, modelOptions, typeOptions]);

  const filtered = useMemo(
    () =>
      byCondition.filter(
        (r) =>
          (!makes.length || makes.includes(r.make)) &&
          (!models.length || models.includes(r.model)) &&
          (!types.length || types.includes(r.type))
      ),
    [byCondition, makes, models, types]
  );

  const totals = useMemo(() => {
    const units = filtered.reduce((s, r) => s + (Number(r.units) || 0), 0);
    const vdp = filtered.reduce((s, r) => s + (Number(r.vdp) || 0), 0);
    return { units, vdp, ratio: vdpPerUnit(vdp, units) };
  }, [filtered]);

  const sections = useMemo(
    () =>
      TABLES.map((t) => ({
        key: t.key,
        label: t.label,
        rows: sortGroups(groupRows(filtered, t), sorts[t.key]),
        totals,
      })),
    [filtered, totals, sorts]
  );

  const hasFilters =
    condition !== 'all' || makes.length || models.length || types.length;

  const resetFilters = () => {
    setCondition('all');
    setMakes([]);
    setModels([]);
    setTypes([]);
  };

  const dealersLabel = clientIds?.length
    ? `${clientIds.length} ${clientIds.length === 1 ? 'dealer' : 'dealers'}`
    : 'All dealers';

  const onDownload = async (kind) => {
    const listOrAll = (sel) => (sel.length ? sel.join(', ') : '');
    const meta = {
      from,
      to,
      periodLabel,
      dealersLabel,
      filters: [
        { label: 'Condition', value: condition === 'all' ? '' : condition },
        { label: 'Make', value: listOrAll(makes) },
        { label: 'Model', value: listOrAll(models) },
        { label: 'Type', value: listOrAll(types) },
      ],
    };
    setExporting(kind);
    setExportError(null);
    try {
      if (kind === 'pdf') {
        await downloadInventoryMixPdf(sections, meta);
      } else {
        const workbookSections = TABLES.map((t) => ({
          key: t.key,
          label: t.label,
          rows: groupRowsByDealer(filtered, t, dealerNamesById, sorts[t.key]),
          totals,
        }));
        await downloadInventoryMixXlsx(workbookSections, meta);
      }
    } catch (err) {
      setExportError(err?.message || 'Download failed.');
    } finally {
      setExporting(null);
    }
  };

  const sub = [
    periodLabel,
    dealersLabel,
    'Units = current inventory · VDP = views in range',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Card title="Inventory Mix — Make · Model · Type" sub={sub} style={{ marginBottom: 16 }}>
      <div className="vdp-mix-filters">
        <div className="vdp-grp">
          <label>Condition</label>
          <Seg value={condition} options={CONDITION_OPTS} onChange={setCondition} />
        </div>
        <div className="vdp-grp">
          <label>Make</label>
          <VdpMultiFilter
            allLabel="All makes"
            noun="makes"
            options={makeOptions}
            selected={makes}
            disabled={loading}
            onChange={(next) => {
              setMakes(next);
              setModels([]);
              setTypes([]);
            }}
          />
        </div>
        <div className="vdp-grp">
          <label>Model</label>
          <VdpMultiFilter
            allLabel="All models"
            noun="models"
            options={modelOptions}
            selected={models}
            disabled={loading}
            onChange={(next) => {
              setModels(next);
              setTypes([]);
            }}
          />
        </div>
        <div className="vdp-grp">
          <label>Type</label>
          <VdpMultiFilter
            allLabel="All types"
            noun="types"
            options={typeOptions}
            selected={types}
            disabled={loading}
            onChange={setTypes}
          />
        </div>
        {hasFilters ? (
          <button type="button" className="vdp-dealer-multi-link" onClick={resetFilters}>
            Reset
          </button>
        ) : null}
        <div className="vdp-toolbar-spacer" aria-hidden="true" />
        <DownloadMenu
          disabled={loading || !filtered.length}
          busy={exporting}
          onPick={onDownload}
        />
      </div>

      {error ? <div className="vdp-mix-error">{error}</div> : null}
      {exportError ? <div className="vdp-mix-error">{exportError}</div> : null}

      <div className="vdp-mix-grid">
        {sections.map((s) => (
          <MixTable
            key={s.key}
            label={s.label}
            rows={s.rows}
            totals={s.totals}
            loading={loading}
            sort={sorts[s.key]}
            onSort={(k, dir) =>
              setSorts((prev) => ({ ...prev, [s.key]: nextSort(prev[s.key], k, dir) }))
            }
          />
        ))}
      </div>
    </Card>
  );
}
