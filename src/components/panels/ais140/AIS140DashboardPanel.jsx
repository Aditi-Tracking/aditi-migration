import { useEffect, useMemo, useState } from 'react'
import { ArcElement, BarElement, CategoryScale, Chart as ChartJS, Legend, LinearScale, Tooltip } from 'chart.js'
import { Bar, Doughnut } from 'react-chartjs-2'
import { useChartTheme } from '../../../hooks/useChartTheme'
import TopPagination from '../../shared/table/TopPagination'
import {
  AIS140_PAGE_SIZE,
  EMPTY_AIS140_FILTERS,
  fetchAis140Raw,
  filterAisRows,
  formatMoneyAdaptive,
  normalizeAisRows,
  STATUS_COLORS,
  sumBy,
  uniqueSorted,
} from '../../../lib/ais140Dashboard'

ChartJS.register(CategoryScale, LinearScale, BarElement, ArcElement, Tooltip, Legend)

// AIS 140 Dashboard — device stock batches (vendor tabs of one Google Sheet) with the client sale
// and payment status of each device. Fetched on mount, re-polled every 3 min, filtered fully
// client-side. 100% read-only. See lib/ais140Dashboard.js for the data shape and quirks.
const REFRESH_MS = 3 * 60 * 1000
const INR = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`
const SELECT = 'px-2.5 py-1.5 rounded-lg border border-border bg-surface-2 text-text text-[12px]'
const COLUMNS = ['Batch', 'Sr', 'Client', 'SO No', 'Amount', 'Received', 'Balance', 'Payment', 'Accounts Remark', 'Remark']

// Received Amount = total paid across ALL rows and Not Received Amount = total balance across ALL
// rows, so Total Amount − Received Amount = Not Received Amount always holds (verified: amount −
// received === balance on every row). Partially Paid is a subset shown for detail.
// Every tile is a filter: clicking one sets status/cond on the shared filters, which drives the
// charts and the table; clicking it again clears it. Tile numbers come from `baseRows` (all other
// filters applied, but NOT status/cond) so they stay stable while one tile is selected.
function Kpis({ rows, batches, filters, onChange }) {
  const stock = batches.reduce((s, b) => s + b.stock, 0)
  const by = (st) => rows.filter((r) => r.status === st)
  const partial = by('Partially paid')
  const paid = rows.filter((r) => r.received > 0)
  const pending = rows.filter((r) => r.balance > 0)
  const dev = (n) => `${n.toLocaleString('en-IN')} device${n === 1 ? '' : 's'}`
  const tiles = [
    { label: 'Total Stock', value: stock.toLocaleString('en-IN'), sub: '', status: '', cond: '' },
    { label: 'Sold Devices', value: rows.length.toLocaleString('en-IN'), sub: '', status: '', cond: '' },
    { label: 'Total Amount', value: formatMoneyAdaptive(sumBy(rows, 'amount')), sub: dev(rows.filter((r) => r.amount > 0).length), status: '', cond: 'billed' },
    { label: 'Received Amount', value: formatMoneyAdaptive(sumBy(rows, 'received')), sub: dev(paid.length), status: '', cond: 'received' },
    {
      label: 'Partially Paid Amount',
      value: formatMoneyAdaptive(sumBy(partial, 'amount')),
      sub: `${dev(partial.length)} · Paid ${formatMoneyAdaptive(sumBy(partial, 'received'))} · Due ${formatMoneyAdaptive(sumBy(partial, 'balance'))}`,
      status: 'Partially paid',
      cond: '',
    },
    { label: 'Not Received Amount', value: formatMoneyAdaptive(sumBy(rows, 'balance')), sub: dev(pending.length), status: '', cond: 'pending' },
  ]
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
      {tiles.map((t) => {
        const active = (t.status || t.cond) && filters.status === t.status && filters.cond === t.cond
        return (
          <button
            key={t.label}
            type="button"
            onClick={() => onChange(active || !(t.status || t.cond) ? { status: '', cond: '' } : { status: t.status, cond: t.cond })}
            className={`relative overflow-hidden rounded-xl border bg-surface pt-4 px-3.5 pb-3.5 min-h-[92px] min-w-0 text-left transition-colors ${active ? 'border-primary ring-1 ring-primary' : 'border-border hover:border-primary/40'}`}
          >
            <div className="absolute top-0 left-0 right-0 h-[3px] rounded-t-xl bg-primary" />
            <div className="text-[12px] font-bold text-text-muted uppercase tracking-wide">{t.label}</div>
            <div className="text-[20px] font-bold text-text mt-1.5 leading-tight">{t.value}</div>
            <div className="text-[11px] text-text-muted mt-1 leading-snug">{t.sub}</div>
          </button>
        )
      })}
    </div>
  )
}

function StatusChart({ rows, filters, onChange }) {
  const { tickColor } = useChartTheme()
  const { labels, counts } = useMemo(() => {
    const m = new Map()
    rows.forEach((r) => m.set(r.status, (m.get(r.status) || 0) + 1))
    return { labels: [...m.keys()], counts: [...m.values()] }
  }, [rows])
  const data = { labels, datasets: [{ data: counts, backgroundColor: labels.map((l) => STATUS_COLORS[l] || '#94a3b8'), borderWidth: 0 }] }
  const options = {
    plugins: { legend: { position: 'right', labels: { color: tickColor, boxWidth: 10, font: { family: 'DM Sans', size: 12.5 } } } },
    onClick: (_e, els) => {
      if (!els.length) return
      const s = labels[els[0].index]
      onChange({ cond: '', status: filters.status === s ? '' : s })
    },
    responsive: true,
    maintainAspectRatio: false,
  }
  return (
    <div className="rounded-xl border border-border bg-surface px-3.5 py-2.5">
      <div className="text-[14.5px] font-semibold text-text mb-1.5">Payment Status</div>
      <div style={{ height: 240 }}>{rows.length ? <Doughnut data={data} options={options} /> : <div className="text-center py-16 text-text-muted text-[13px]">No data</div>}</div>
    </div>
  )
}

function BatchChart({ rows, batches, filters, onChange }) {
  const { tickColor, gridColor } = useChartTheme()
  const { labels, received, balance } = useMemo(() => {
    const ids = batches.map((b) => b.id).filter((id) => rows.some((r) => r.batch === id))
    const by = (id, k) => rows.filter((r) => r.batch === id).reduce((s, r) => s + r[k], 0)
    return { labels: ids, received: ids.map((i) => by(i, 'received')), balance: ids.map((i) => by(i, 'balance')) }
  }, [rows, batches])
  const data = {
    labels,
    datasets: [
      { label: 'Received', data: received, backgroundColor: '#10b981', borderRadius: 4, maxBarThickness: 44, stack: 's' },
      { label: 'Balance', data: balance, backgroundColor: '#ff5c7c', borderRadius: 4, maxBarThickness: 44, stack: 's' },
    ],
  }
  const options = {
    plugins: {
      legend: { position: 'top', labels: { color: tickColor, boxWidth: 10, font: { family: 'DM Sans', size: 12.5 } } },
      tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${INR(c.parsed.y)}` } },
    },
    onClick: (_e, els) => {
      if (!els.length) return
      const b = labels[els[0].index]
      onChange({ batch: filters.batch === b ? '' : b })
    },
    scales: {
      x: { stacked: true, ticks: { color: tickColor, font: { family: 'DM Sans', size: 11 }, maxRotation: 45 }, grid: { display: false } },
      y: { stacked: true, ticks: { color: tickColor, font: { family: 'DM Sans', size: 11.5 }, callback: (v) => formatMoneyAdaptive(v) }, grid: { color: gridColor }, beginAtZero: true },
    },
    responsive: true,
    maintainAspectRatio: false,
  }
  return (
    <div className="rounded-xl border border-border bg-surface px-3.5 py-2.5">
      <div className="text-[14.5px] font-semibold text-text mb-1.5">By Batch</div>
      <div style={{ height: 240 }}>{labels.length ? <Bar data={data} options={options} /> : <div className="text-center py-16 text-text-muted text-[13px]">No data</div>}</div>
    </div>
  )
}

function EntriesTable({ rows, page, onPageChange }) {
  const start = page * AIS140_PAGE_SIZE
  const pageRows = rows.slice(start, start + AIS140_PAGE_SIZE)
  return (
    <div className="rounded-xl border border-border bg-surface p-3.5">
      <div className="flex items-center justify-between mb-2.5">
        <div className="text-[14px] font-semibold text-text">Entries</div>
        <TopPagination page={page} pageSize={AIS140_PAGE_SIZE} total={rows.length} onPageChange={onPageChange} zeroIndexed />
      </div>
      {!rows.length ? (
        <div className="text-center py-10 text-text-muted text-[14px]">No entries found.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[13.5px]">
            <thead>
              <tr className="border-b-2 border-border">
                {COLUMNS.map((c) => (
                  <th key={c} className="px-2.5 py-2 text-[11.5px] font-bold uppercase tracking-wide text-text-muted whitespace-nowrap text-center">{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pageRows.map((r, i) => (
                <tr key={`${r.batch}-${r.srNo}-${i}`} className="border-b border-border/60">
                  <td className="px-2.5 py-2 text-center whitespace-nowrap">{r.batch}</td>
                  <td className="px-2.5 py-2 text-center">{r.srNo}</td>
                  <td className="px-2.5 py-2 text-left">{r.client}</td>
                  <td className="px-2.5 py-2 text-center whitespace-nowrap">{r.so || '—'}</td>
                  <td className="px-2.5 py-2 text-center">{INR(r.amount)}</td>
                  <td className="px-2.5 py-2 text-center">{INR(r.received)}</td>
                  <td className="px-2.5 py-2 text-center">{INR(r.balance)}</td>
                  <td className="px-2.5 py-2 text-center whitespace-nowrap">
                    <span className="inline-block rounded-full px-2 py-0.5 text-[11.5px] font-semibold" style={{ background: `${STATUS_COLORS[r.status] || '#94a3b8'}22`, color: STATUS_COLORS[r.status] || '#94a3b8' }}>
                      {r.status}
                    </span>
                  </td>
                  <td className="px-2.5 py-2 text-center whitespace-nowrap">{r.accRemark || '—'}</td>
                  <td className="px-2.5 py-2 text-left">{r.remark || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export default function AIS140DashboardPanel() {
  const [data, setData] = useState({ batches: [], rows: [] })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [lastSync, setLastSync] = useState(null)
  const [refreshing, setRefreshing] = useState(false)
  const [filters, setFilters] = useState(EMPTY_AIS140_FILTERS)
  const [page, setPage] = useState(0)

  // `background` swallows failures so a transient hiccup in the auto-poll never replaces good
  // on-screen numbers with an error banner (same convention as the Collections dashboard).
  async function load({ silent = false, background = false, forceRefresh = false } = {}) {
    if (!silent) setLoading(true)
    if (!background) setError('')
    try {
      setData(normalizeAisRows(await fetchAis140Raw({ forceRefresh })))
      setLastSync(new Date())
    } catch (e) {
      if (background) console.warn('AIS 140 background refresh failed:', e)
      else setError(e.message)
    } finally {
      if (!silent) setLoading(false)
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mount-time fetch
    load()
  }, [])
  useEffect(() => {
    const id = setInterval(() => load({ silent: true, background: true, forceRefresh: true }), REFRESH_MS)
    return () => clearInterval(id)
  }, [])
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- back to page 1 on any filter change
    setPage(0)
  }, [filters])

  async function handleRefresh() {
    setRefreshing(true)
    await load({ silent: true, forceRefresh: true })
    setRefreshing(false)
  }
  const patch = (p) => setFilters((f) => ({ ...f, ...p }))

  const { batches, rows } = data
  const vendors = useMemo(() => uniqueSorted(rows, 'vendor'), [rows])
  const statuses = useMemo(() => uniqueSorted(rows, 'status'), [rows])
  const batchOptions = useMemo(() => batches.filter((b) => !filters.vendor || b.vendor === filters.vendor), [batches, filters.vendor])
  const filtered = useMemo(() => filterAisRows(rows, filters), [rows, filters])
  const baseRows = useMemo(() => filterAisRows(rows, { ...filters, status: '', cond: '' }), [rows, filters])
  const scopedBatches = useMemo(() => batches.filter((b) => !filters.vendor || b.vendor === filters.vendor), [batches, filters.vendor])

  return (
    <div className="px-4 sm:px-6 py-5">
      <div className="flex items-center justify-between gap-3 mb-1 flex-wrap">
        <div>
          <div className="text-[16px] font-semibold text-text">AIS 140</div>
          <div className="text-[11.5px] text-text-muted mt-0.5">Home › Dashboards › AIS 140</div>
        </div>
        <div className="flex items-center gap-3">
          {lastSync && <span className="text-[11px] text-text-muted">Sync: {lastSync.toLocaleTimeString('en-IN')}</span>}
          <button type="button" onClick={handleRefresh} disabled={refreshing || loading} className="text-[12px] font-semibold rounded-md px-3 py-1.5 border border-primary/30 text-primary disabled:opacity-60">
            ↻ {refreshing ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </div>

      {loading && <div className="text-center py-16 text-text-muted text-[13px]">⏳ Loading…</div>}
      {!loading && error && <div className="mt-4 rounded-lg border border-danger/30 bg-danger/10 px-4 py-3.5 text-[13px] text-danger">⚠️ Data load failed: {error}</div>}

      {!loading && !error && (
        <div className="mt-5 flex flex-col gap-3">
          <Kpis rows={baseRows} filters={filters} onChange={patch} batches={filters.batch ? batches.filter((b) => b.id === filters.batch) : scopedBatches} />

          <div className="flex items-center justify-end gap-2 flex-wrap">
            <input
              type="search"
              placeholder="Search client / SO No"
              value={filters.search}
              onChange={(e) => patch({ search: e.target.value })}
              className={`${SELECT} w-[200px]`}
            />
            <select value={filters.vendor} onChange={(e) => patch({ vendor: e.target.value, batch: '' })} className={`${SELECT} w-[130px]`}>
              <option value="">All Vendors</option>
              {vendors.map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
            <select value={filters.batch} onChange={(e) => patch({ batch: e.target.value })} className={`${SELECT} w-[190px]`}>
              <option value="">All Batches</option>
              {batchOptions.map((b) => <option key={b.id} value={b.id}>{b.id}</option>)}
            </select>
            <select value={filters.status} onChange={(e) => patch({ status: e.target.value })} className={`${SELECT} w-[150px]`}>
              <option value="">All Payments</option>
              {statuses.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <button type="button" onClick={() => setFilters(EMPTY_AIS140_FILTERS)} className="shrink-0 px-3 py-1.5 rounded-lg border border-border text-text-muted text-[12px] font-semibold">
              Clear
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <StatusChart rows={baseRows} filters={filters} onChange={patch} />
            <BatchChart rows={filtered} batches={batches} filters={filters} onChange={patch} />
          </div>

          <EntriesTable rows={filtered} page={page} onPageChange={setPage} />
        </div>
      )}
    </div>
  )
}
