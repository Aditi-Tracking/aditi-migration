// AIS 140 Dashboard — read-only view over a Google Apps Script endpoint (a Google Sheet exposed
// as a web app), same integration shape as lib/collectionsDashboard.js (plain fetch, no Supabase).
//
// Raw shape: { tabCount, totalStock, tabs: [{ tab, vendor, stock, date: 'DD-MM-YYYY', columns,
// rowCount, rows: [{ rowNumber, 'SR NO', CLIENT, 'SO NO', Amount, 'Payment Received', Balance,
// Payment, 'Accoumnts Person Remarks', Remark? }] }] }. One tab = one AIS 140 device stock batch
// bought from a vendor (ECOGAS / TNAVIC); each row is one device sold against a sales order.
//
// Quirks handled in normalizeAisRows:
// - Amount / Payment Received / Balance are numbers OR '' / '-' (not yet entered / nil) -> 0.
// - Payment is '' for batches the accounts person hasn't updated yet -> shown as 'Not Updated'.
// - A tab can have zero rows (an empty upcoming batch) -> contributes nothing but still counts
//   toward the vendor stock total.
// - Column header 'Accoumnts Person Remarks' is misspelled in the sheet itself; read verbatim.
const AIS140_URL = 'https://script.google.com/macros/s/AKfycbxau6UW9n7z49adbQJl9Z6IkNYEhfLkMT5UaZTpU3M9qzDHvH6AMJx9H55w6xsEuWk/exec'

export const AIS140_PAGE_SIZE = 25
export const NOT_UPDATED = 'Not Updated'
export const EMPTY_AIS140_FILTERS = { vendor: '', batch: '', status: '', cond: '', search: '' }

// Same permission shape as canAccessCollections: no backend column yet, so permissions.can_view_ais140
// is undefined today and this falls back to the owner/mis/pc/ea role check.
export function canAccessAIS140(currentUser, permissions) {
  if (permissions?.can_view_ais140 === undefined) {
    const r = String(currentUser?.rawRole || currentUser?.role || '').toLowerCase().trim()
    return r === 'owner' || r === 'mis' || r === 'pc' || r === 'executive assistant' || r === 'ea'
  }
  return permissions.can_view_ais140 === 'true'
}

async function fetchWithRetry(url, attempts = 4, delayMs = 700) {
  let lastErr
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url)
      if (res.ok) return res
      lastErr = new Error(String(res.status))
    } catch (e) {
      lastErr = e
    }
    if (i < attempts - 1) await new Promise((r) => setTimeout(r, delayMs))
  }
  throw lastErr
}

const CACHE_KEY = 'ais140Raw:cache:v1'
const CACHE_TTL_MS = 5 * 60 * 1000

export async function fetchAis140Raw({ forceRefresh = false } = {}) {
  if (!forceRefresh) {
    try {
      const c = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null')
      if (c && Date.now() - c.ts < CACHE_TTL_MS) return c.data
    } catch {
      // Corrupt/unavailable cache — fall through to a real fetch.
    }
  }
  const res = await fetchWithRetry(AIS140_URL)
  const json = await res.json()
  if (!json || !Array.isArray(json.tabs)) throw new Error('API returned an unexpected shape — expected {tabs:[]}')
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data: json }))
  } catch {
    // Storage full — caching is only an optimization.
  }
  return json
}

const num = (v) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

// 'DD-MM-YYYY' -> Date (local); null if malformed.
function parseBatchDate(raw) {
  const m = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(String(raw || '').trim())
  if (!m) return null
  const d = new Date(+m[3], +m[2] - 1, +m[1])
  return isNaN(d.getTime()) ? null : d
}

// Returns { batches, rows }. batches: one per tab (including empty ones), oldest first; rows: one
// per device row with its batch info attached.
export function normalizeAisRows(raw) {
  const batches = []
  const rows = []
  for (const t of raw?.tabs || []) {
    const vendor = String(t.vendor || '').trim() || 'Unknown'
    const date = parseBatchDate(t.date)
    const batchId = `${vendor} ${t.stock ?? ''} · ${t.date || ''}`.replace(/\s+/g, ' ').trim()
    const batch = { id: batchId, vendor, stock: num(t.stock), date, dateStr: String(t.date || ''), tab: t.tab }
    batches.push(batch)
    for (const r of t.rows || []) {
      const client = String(r.CLIENT || '').trim()
      const so = String(r['SO NO'] ?? '').trim()
      if (!client && !so) continue
      const payment = String(r.Payment || '').trim() || NOT_UPDATED
      rows.push({
        batch: batchId,
        vendor,
        batchDate: date,
        srNo: r['SR NO'],
        client: client || '—',
        so,
        amount: num(r.Amount),
        received: num(r['Payment Received']),
        balance: num(r.Balance),
        status: payment,
        accRemark: String(r['Accoumnts Person Remarks'] || '').trim(),
        remark: String(r.Remark || '').trim(),
      })
    }
  }
  batches.sort((a, b) => (a.date || 0) - (b.date || 0))
  return { batches, rows }
}

export function uniqueSorted(rows, key) {
  return [...new Set(rows.map((r) => r[key]).filter(Boolean))].sort()
}

// `cond` is a KPI-tile condition on top of `status`: 'billed' (amount > 0) 'received' (paid > 0) or 'pending' (balance > 0).
export function filterAisRows(rows, { vendor, batch, status, cond, search }) {
  const q = search.trim().toLowerCase()
  return rows.filter((r) => {
    if (vendor && r.vendor !== vendor) return false
    if (batch && r.batch !== batch) return false
    if (status && r.status !== status) return false
    if (cond === 'billed' && !(r.amount > 0)) return false
    if (cond === 'received' && !(r.received > 0)) return false
    if (cond === 'pending' && !(r.balance > 0)) return false
    if (q && !r.client.toLowerCase().includes(q) && !r.so.toLowerCase().includes(q)) return false
    return true
  })
}

export function sumBy(rows, key) {
  return rows.reduce((s, r) => s + r[key], 0)
}

export const STATUS_COLORS = {
  Received: '#10b981',
  'Partially paid': '#f0a500',
  'Not Received': '#ff5c7c',
  'Not Checked': '#a78bfa',
  Cancelled: '#6b7280',
  [NOT_UPDATED]: '#3b82f6',
}

export function formatMoneyAdaptive(n) {
  const v = Number(n) || 0
  const sign = v < 0 ? '-' : ''
  const abs = Math.abs(v)
  if (abs >= 10000000) return `${sign}₹${(abs / 10000000).toFixed(2)}Cr`
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(2)}L`
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(1)}k`
  return `${sign}₹${Math.round(abs).toLocaleString('en-IN')}`
}
