'use client';

import { useEffect, useMemo, useState } from 'react';
import { useClient } from '@/components/dashboard/ClientContext';
import { useDropdown } from '@/components/dashboard/useDropdown';
import {
  ALL_DEALER_ID,
  isAllDealerClient,
} from '@/lib/dashboard/allDealers';
import {
  formatInventoryUnits,
  formatInventoryValue,
} from '@/lib/inventory/formatInventory';
import { downloadInventoryListCsv } from '@/lib/inventory/inventoryListCsv';
import { groupInventoryListRows } from '@/lib/inventory/inventoryListDisplay';
import { inventoryReportSourceLabel } from '@/lib/inventory/inventoryPipeline';
import {
  DEFAULT_INVENTORY_MULTI_FILTERS,
  INVENTORY_MULTI_CONDITION_OPTIONS,
  inventoryFiltersActive,
  mergeInventoryFilterOptions,
  normalizeInventoryMultiFilters,
} from '@/lib/inventory/inventoryReportFilters';
import {
  defaultInventoryReportDate,
  formatInventoryDateLabel,
  normalizeInventoryReportDate,
  writeStoredInventoryReportDate,
} from '@/lib/inventory/inventoryReportPrefs';
import { fetchInventoryAnalyseReport } from '@/lib/api/inventoryAnalyseApi';
import { rowsToInventoryDonutData } from '@/lib/inventory/inventoryDonutData';

const FILTER_FIELDS = [
  { id: 'make', label: 'Manufacturer', optionKey: 'makes' },
  { id: 'model', label: 'Brand / Model', optionKey: 'models' },
  { id: 'location', label: 'Location', optionKey: 'locations' },
  { id: 'year', label: 'Year', optionKey: 'years' },
  { id: 'condition', label: 'Condition', optionKey: 'conditions' },
  { id: 'type', label: 'Type', optionKey: 'types' },
];

function DealerSearchSelect({
  label = 'Dealer',
  dealers = [],
  value = '',
  onChange,
  disabled = false,
  placeholder = 'Select a Dealer',
  loading = false,
}) {
  const { open, toggle, close, ref } = useDropdown();
  const [search, setSearch] = useState('');

  const selectedLabel = useMemo(() => {
    if (!value) return '';
    if (value === ALL_DEALER_ID) return 'All Dealers';
    return dealers.find((d) => d.id === value)?.name || '';
  }, [dealers, value]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return dealers;
    return dealers.filter(
      (d) =>
        String(d.name || '').toLowerCase().includes(q)
        || String(d.id || '').toLowerCase().includes(q),
    );
  }, [dealers, search]);

  const showAllDealers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return 'all dealers'.includes(q);
  }, [search]);

  useEffect(() => {
    if (!open) setSearch('');
  }, [open]);

  const pick = (id) => {
    onChange(id);
    close();
  };

  return (
    <div
      className={`ia-field ia-dealer${open ? ' is-open' : ''}${value ? ' is-active' : ''}`}
      ref={ref}
    >
      <span className="ia-field__label">{label}</span>
      <button
        type="button"
        className={`ia-multi__trigger ia-dealer__trigger${value ? ' is-selected' : ''}`}
        onClick={toggle}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className={`ia-multi__trigger-text${!value ? ' is-placeholder' : ''}`}>
          {loading ? 'Loading dealers…' : selectedLabel || placeholder}
        </span>
        <span className="ia-multi__caret" aria-hidden>
          {open ? '▴' : '▾'}
        </span>
      </button>

      {open && (
        <div className="ia-multi__menu ia-dealer__menu" role="listbox">
          <div className="ia-dealer__search">
            <input
              type="search"
              className="ia-dealer__search-input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search dealer…"
              autoFocus
              aria-label="Search dealer"
            />
          </div>
          {showAllDealers && (
            <button
              type="button"
              className={`ia-multi__option${value === ALL_DEALER_ID ? ' is-checked' : ''}`}
              onClick={() => pick(ALL_DEALER_ID)}
              role="option"
              aria-selected={value === ALL_DEALER_ID}
            >
              <span className="ia-multi__check" aria-hidden>
                {value === ALL_DEALER_ID ? '✓' : ''}
              </span>
              <span>All Dealers</span>
            </button>
          )}
          {filtered.length === 0 && !showAllDealers ? (
            <div className="ia-dealer__empty">No dealers match</div>
          ) : (
            filtered.map((d) => {
              const checked = value === d.id;
              return (
                <button
                  key={d.id}
                  type="button"
                  className={`ia-multi__option${checked ? ' is-checked' : ''}`}
                  onClick={() => pick(d.id)}
                  role="option"
                  aria-selected={checked}
                >
                  <span className="ia-multi__check" aria-hidden>
                    {checked ? '✓' : ''}
                  </span>
                  <span>{d.name}</span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

function MultiFilterSelect({
  label,
  options = [],
  values = [],
  onChange,
  disabled = false,
  allLabel = 'All',
}) {
  const { open, toggle, ref } = useDropdown();
  const selected = Array.isArray(values) ? values : [];
  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const triggerText = useMemo(() => {
    if (!selected.length) return allLabel;
    if (selected.length === 1) return selected[0];
    if (selected.length <= 3) return selected.join(', ');
    return `${selected.length} selected`;
  }, [selected, allLabel]);

  const toggleValue = (value) => {
    if (value === 'All') {
      onChange([]);
      return;
    }
    if (selectedSet.has(value)) {
      onChange(selected.filter((v) => v !== value));
    } else {
      onChange([...selected, value]);
    }
  };

  const choiceOptions = options.filter((o) => o.value !== 'All');

  return (
    <div className={`ia-field ia-multi${open ? ' is-open' : ''}${selected.length ? ' is-active' : ''}`} ref={ref}>
      <span className="ia-field__label">{label}</span>
      <button
        type="button"
        className={`ia-multi__trigger${selected.length ? ' is-selected' : ''}`}
        onClick={toggle}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="ia-multi__trigger-text">{triggerText}</span>
        <span className="ia-multi__caret" aria-hidden>
          {open ? '▴' : '▾'}
        </span>
      </button>

      {selected.length > 0 && (
        <div className="ia-multi__chips">
          {selected.map((value) => (
            <button
              key={value}
              type="button"
              className="ia-multi__chip"
              onClick={() => toggleValue(value)}
              title={`Remove ${value}`}
            >
              <span>{value}</span>
              <span aria-hidden>×</span>
            </button>
          ))}
        </div>
      )}

      {open && (
        <div className="ia-multi__menu" role="listbox" aria-multiselectable="true">
          <button
            type="button"
            className={`ia-multi__option${!selected.length ? ' is-checked' : ''}`}
            onClick={() => onChange([])}
          >
            <span className="ia-multi__check" aria-hidden>
              {!selected.length ? '✓' : ''}
            </span>
            <span>{allLabel}</span>
          </button>
          {choiceOptions.map((opt) => {
            const checked = selectedSet.has(opt.value);
            return (
              <button
                key={opt.value}
                type="button"
                className={`ia-multi__option${checked ? ' is-checked' : ''}`}
                onClick={() => toggleValue(opt.value)}
                role="option"
                aria-selected={checked}
              >
                <span className="ia-multi__check" aria-hidden>
                  {checked ? '✓' : ''}
                </span>
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function RefreshIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <polyline points="23 4 23 10 17 10" />
      <polyline points="1 20 1 14 7 14" />
      <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10" />
      <path d="M20.49 15a9 9 0 0 1-14.85 3.36L1 14" />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  );
}

function TypeDonut({ rows = [], totalUnits = 0 }) {
  const data = useMemo(() => rowsToInventoryDonutData(rows), [rows]);
  const total = totalUnits || data.reduce((sum, row) => sum + row.value, 0);
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="ia-card__body ia-card__body--type">
      <div className="ia-donut" aria-hidden={data.length === 0}>
        <svg viewBox="0 0 120 120" className="ia-donut__svg">
          <circle
            cx="60"
            cy="60"
            r={radius}
            fill="none"
            stroke="var(--bd)"
            strokeWidth="16"
          />
          {data.map((slice) => {
            const length =
              total > 0 ? (slice.value / total) * circumference : 0;
            const el = (
              <circle
                key={slice.name}
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                stroke={slice.color}
                strokeWidth="16"
                strokeDasharray={`${length} ${circumference - length}`}
                strokeDashoffset={-offset}
                strokeLinecap="butt"
              />
            );
            offset += length;
            return el;
          })}
        </svg>
        <div className="ia-donut__center">
          <span className="ia-donut__center-value">
            {formatInventoryUnits(total)}
          </span>
          <span className="ia-donut__center-label">UNITS</span>
        </div>
      </div>

      <div className="ia-legend">
        <div className="ia-legend__title">By percentage</div>
        {data.length === 0 ? (
          <div className="ia-legend__empty">No types yet</div>
        ) : (
          <ul className="ia-legend__list">
            {data.map((slice) => {
              const pct =
                slice.pct ||
                (total > 0 ? (slice.value / total) * 100 : 0);
              return (
                <li key={slice.name} className="ia-legend__item">
                  <span
                    className="ia-legend__dot"
                    style={{ background: slice.color }}
                    aria-hidden
                  />
                  <span className="ia-legend__name" title={slice.name}>
                    {slice.name}
                  </span>
                  <span className="ia-legend__pct">{pct.toFixed(1)}%</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

function BreakdownTable({ labelHeader, rows = [], totalUnits = 0, totalValue = 0 }) {
  return (
    <div className="ia-table">
      <div className="ia-table__head">
        <span>{labelHeader}</span>
        <span>Units</span>
        <span>Total Value</span>
      </div>
      <div className="ia-table__body">
        {rows.length === 0 ? (
          <div className="ia-table__empty">No data yet</div>
        ) : (
          rows.map((row, index) => (
            <div
              key={`${row.label}-${index}`}
              className={`ia-table__row${index % 2 === 1 ? ' ia-table__row--alt' : ''}`}
            >
              <span className="ia-table__label" title={row.label}>
                <span
                  className="ia-legend__dot"
                  style={{ background: row.color }}
                  aria-hidden
                />
                {row.label}
              </span>
              <span className="ia-table__num">
                {formatInventoryUnits(row.units)}
              </span>
              <span className="ia-table__num">
                {formatInventoryValue(row.totalValue)}
              </span>
            </div>
          ))
        )}
      </div>
      <div className="ia-table__foot">
        <span>Grand Total</span>
        <span>{formatInventoryUnits(totalUnits)}</span>
        <span>{formatInventoryValue(totalValue)}</span>
      </div>
    </div>
  );
}

function SectionHeader({ title, action }) {
  return (
    <div className="ia-section__head">
      <h3 className="ia-section__title">{title}</h3>
      {action}
    </div>
  );
}

function InventoryListTable({ list }) {
  const displayRows = useMemo(
    () => groupInventoryListRows(list?.rows ?? []),
    [list?.rows],
  );

  return (
    <div className="ia-list">
      <div className="ia-list__head">
        <span>Manufacturer</span>
        <span>Brand / Model</span>
        <span>Condition</span>
        <span>Units</span>
        <span>Average Price</span>
        <span>Total Value</span>
      </div>
      <div className="ia-list__body">
        {displayRows.length === 0 ? (
          <div className="ia-list__empty">No inventory rows yet</div>
        ) : (
          displayRows.map((row, index) => {
            const units = Number(row.units) || 0;
            const totalValue = Number(row.totalValue) || 0;
            const avg = units > 0 ? totalValue / units : 0;
            return (
              <div
                key={`${row.manufacturer}-${row.brandModel}-${row.condition}-${index}`}
                className={`ia-list__row${index % 2 === 1 ? ' ia-list__row--alt' : ''}`}
              >
                <span
                  className={`ia-list__cell ia-list__cell--make${
                    row.showManufacturer ? ' is-show' : ''
                  }`}
                  title={row.showManufacturer ? row.manufacturer : undefined}
                >
                  {row.showManufacturer ? row.manufacturer : ''}
                </span>
                <span className="ia-list__cell" title={row.brandModel}>
                  {row.brandModel}
                </span>
                <span className="ia-list__cell">{row.conditionLabel}</span>
                <span className="ia-list__cell ia-list__cell--num">
                  {formatInventoryUnits(units)}
                </span>
                <span className="ia-list__cell ia-list__cell--num">
                  {formatInventoryValue(avg)}
                </span>
                <span className="ia-list__cell ia-list__cell--num">
                  {formatInventoryValue(totalValue)}
                </span>
              </div>
            );
          })
        )}
      </div>
      <div className="ia-list__foot">
        <span className="ia-list__foot-label">Grand Total</span>
        <span aria-hidden />
        <span aria-hidden />
        <span>{formatInventoryUnits(list?.totalUnits ?? 0)}</span>
        <span>{formatInventoryValue(list?.averagePrice ?? 0)}</span>
        <span>{formatInventoryValue(list?.totalValue ?? 0)}</span>
      </div>
    </div>
  );
}

export default function InventoryAnalyseView() {
  const { dealers, loading: contextDealersLoading } = useClient();
  const [apiDealers, setApiDealers] = useState([]);
  const [apiDealersLoading, setApiDealersLoading] = useState(true);
  const [dealersTick, setDealersTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setApiDealersLoading(true);
    fetch('/api/dashboard/inventory-analyse/dealers', {
      credentials: 'same-origin',
      cache: 'no-store',
    })
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) {
          setApiDealers([]);
          return;
        }
        setApiDealers(Array.isArray(json?.dealers) ? json.dealers : []);
      })
      .catch(() => {
        if (!cancelled) setApiDealers([]);
      })
      .finally(() => {
        if (!cancelled) setApiDealersLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [dealersTick]);

  const contextDealerOptions = useMemo(
    () =>
      (dealers || [])
        .filter((d) => d && !isAllDealerClient(d))
        .map((d) => ({
          id: String(d.ga4CustomerId || d.id || '').trim(),
          name: d.name || 'Unnamed',
        }))
        .filter((d) => d.id),
    [dealers],
  );

  const dealerOptions = useMemo(() => {
    if (contextDealerOptions.length) return contextDealerOptions;
    return apiDealers;
  }, [contextDealerOptions, apiDealers]);

  const dealersLoading =
    dealerOptions.length === 0 &&
    (contextDealersLoading || apiDealersLoading);

  const [clientId, setClientId] = useState('');
  const [reportDate, setReportDate] = useState(() => defaultInventoryReportDate());
  const [filters, setFilters] = useState(DEFAULT_INVENTORY_MULTI_FILTERS);
  const [sections, setSections] = useState(null);
  const [inventoryList, setInventoryList] = useState(null);
  const [filterOptions, setFilterOptions] = useState(null);
  const [meta, setMeta] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const normalizedFilters = useMemo(
    () => normalizeInventoryMultiFilters(filters),
    [filters],
  );

  const hasActiveFilters = useMemo(
    () => inventoryFiltersActive(normalizedFilters),
    [normalizedFilters],
  );

  const dropdownOptions = useMemo(() => {
    const merged = mergeInventoryFilterOptions(filterOptions);
    return {
      ...merged,
      conditions: INVENTORY_MULTI_CONDITION_OPTIONS.map((o) => o.value),
    };
  }, [filterOptions]);

  const selectedDealerName = useMemo(() => {
    if (!clientId) return 'Select a Dealer';
    if (clientId === ALL_DEALER_ID) return 'All Dealers';
    return dealerOptions.find((d) => d.id === clientId)?.name || 'Dealer';
  }, [clientId, dealerOptions]);

  const statusText = useMemo(() => {
    const dateLabel = formatInventoryDateLabel(reportDate) || reportDate || '—';
    return `${dateLabel} · ${selectedDealerName}`;
  }, [reportDate, selectedDealerName]);

  useEffect(() => {
    if (!clientId) {
      setSections(null);
      setInventoryList(null);
      setFilterOptions(null);
      setMeta(null);
      setError(null);
      setLoading(false);
      return undefined;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchInventoryAnalyseReport({
      clientId,
      reportDate,
      filters: normalizedFilters,
    })
      .then((result) => {
        if (cancelled) return;
        setSections(result.sections ?? {});
        setInventoryList(result.inventoryList ?? null);
        setFilterOptions(result.filterOptions ?? null);
        setMeta(result.meta ?? null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err?.message || 'Failed to load inventory.');
        setSections({});
        setInventoryList({
          rows: [],
          totalUnits: 0,
          totalValue: 0,
          averagePrice: 0,
        });
        setMeta(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [clientId, reportDate, normalizedFilters, refreshKey]);

  const setFilterValues = (key, values) => {
    setFilters((prev) => ({ ...prev, [key]: values }));
  };

  const clearAllFilters = () => {
    setFilters(DEFAULT_INVENTORY_MULTI_FILTERS);
  };

  const onDateChange = (value) => {
    const next = normalizeInventoryReportDate(value);
    setReportDate(next);
    writeStoredInventoryReportDate(next);
  };

  const onRefresh = () => {
    setDealersTick((k) => k + 1);
    setRefreshKey((k) => k + 1);
  };

  const onDownload = () => {
    if (!inventoryList?.rows?.length) return;
    const safeName = String(selectedDealerName)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40);
    downloadInventoryListCsv(
      inventoryList,
      `${safeName || 'inventory'}-${reportDate || 'list'}.csv`,
    );
  };

  const typeSection = sections?.type;
  const makeSection = sections?.make;
  const conditionSection = sections?.condition;
  const locationSection = sections?.location;
  const rowCount = meta?.rowCount ?? inventoryList?.totalUnits ?? 0;
  const sourceLabel = inventoryReportSourceLabel(meta || {});

  return (
    <div className={`vdp-view${loading ? ' vdp-view--card-loading' : ''}`}>
      <div className="ia-page">
        <div className="ia-toolbar">
          <div className="ia-toolbar__left">
            <DealerSearchSelect
              label="Dealer"
              dealers={dealerOptions}
              value={clientId}
              onChange={setClientId}
              disabled={dealersLoading}
              loading={dealersLoading}
              placeholder="Select a Dealer"
            />

            <label className="ia-field">
              <span className="ia-field__label">Date</span>
              <input
                className="ia-field__control ia-field__control--date"
                type="date"
                value={reportDate}
                onChange={(e) => onDateChange(e.target.value)}
              />
            </label>

            <button
              type="button"
              className="ia-btn ia-btn--primary"
              onClick={onRefresh}
              disabled={loading || !clientId}
            >
              <RefreshIcon />
              {loading ? 'Loading…' : 'Refresh'}
            </button>
          </div>

          <div className="ia-toolbar__meta" aria-live="polite">
            {statusText}
          </div>
        </div>

        {error && (
          <div className="ia-alert ia-alert--error" role="alert">
            {error}
          </div>
        )}

        {!error && meta?.noSnapshot && (
          <div className="ia-alert" role="status">
            {meta.message || `No inventory snapshot for ${reportDate}`}
          </div>
        )}

        <section className="ia-section">
          <SectionHeader title="Current Inventory" />
          <div className="ia-section__body">
            <div className="ia-filters">
              {FILTER_FIELDS.map((field) => {
                const options =
                  field.id === 'condition'
                    ? INVENTORY_MULTI_CONDITION_OPTIONS
                    : (dropdownOptions[field.optionKey] || ['All'])
                        .filter((value) => value !== 'All')
                        .map((value) => ({
                          value: String(value),
                          label: String(value),
                        }));

                return (
                  <MultiFilterSelect
                    key={field.id}
                    label={field.label}
                    options={options}
                    values={normalizedFilters[field.id] || []}
                    onChange={(next) => setFilterValues(field.id, next)}
                    disabled={loading && !sections}
                    allLabel={`All ${field.label}`}
                  />
                );
              })}
            </div>

            <div className="ia-filters__foot">
              <p className="ia-source-note">
                {sourceLabel}
                {rowCount != null ? ` · ${Number(rowCount).toLocaleString()} units` : ''}
                {meta?.pullDate ? ` · snapshot ${meta.pullDate}` : ''}
              </p>
              <button
                type="button"
                className="ia-btn ia-btn--clear"
                onClick={clearAllFilters}
                disabled={!hasActiveFilters}
              >
                Remove all filters
              </button>
            </div>
          </div>
        </section>

        <section className="ia-analysis" aria-label="Inventory analysis">
          <article className="ia-card ia-card--type">
            <h4 className="ia-card__title">Type</h4>
            <TypeDonut
              rows={typeSection?.rows ?? []}
              totalUnits={typeSection?.totalUnits ?? 0}
            />
          </article>

          <article className="ia-card ia-card--manufacturer">
            <h4 className="ia-card__title">Manufacturer</h4>
            <div className="ia-card__body">
              <BreakdownTable
                labelHeader="Manufacturer"
                rows={makeSection?.rows ?? []}
                totalUnits={makeSection?.totalUnits ?? 0}
                totalValue={makeSection?.totalValue ?? 0}
              />
            </div>
          </article>

          <div className="ia-analysis__stack">
            <article className="ia-card">
              <h4 className="ia-card__title">Condition</h4>
              <div className="ia-card__body">
                <BreakdownTable
                  labelHeader="Condition"
                  rows={conditionSection?.rows ?? []}
                  totalUnits={conditionSection?.totalUnits ?? 0}
                  totalValue={conditionSection?.totalValue ?? 0}
                />
              </div>
            </article>

            <article className="ia-card">
              <h4 className="ia-card__title">Location</h4>
              <div className="ia-card__body">
                <BreakdownTable
                  labelHeader="Location"
                  rows={locationSection?.rows ?? []}
                  totalUnits={locationSection?.totalUnits ?? 0}
                  totalValue={locationSection?.totalValue ?? 0}
                />
              </div>
            </article>
          </div>
        </section>

        <section className="ia-section">
          <SectionHeader
            title="Inventory List"
            action={
              <button
                type="button"
                className="ia-btn ia-btn--ghost"
                onClick={onDownload}
                disabled={!inventoryList?.rows?.length}
              >
                <DownloadIcon />
                Download CSV
              </button>
            }
          />
          <div className="ia-section__body ia-section__body--flush">
            <InventoryListTable list={inventoryList} />
          </div>
        </section>
      </div>
    </div>
  );
}
