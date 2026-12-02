import { SB_HDRS, SB_HDRS_JSON, SB_HDRS_MIN, SB_HDRS_REPR, SUPABASE_URL, getAuthToken } from './supabaseClient'

// Ported from old-portal/js/renewals.js — Renewals & Collections.
// Phase 1a: nav-visibility/location-scoping foundation + the My Customers
// tab's list/calendar/inline-edit/status/reassign functionality.
// Phase 1b: call logging + screenshot attachments + the customer detail
// modal (category editing's sole home, plus reassign moved here from a
// Phase 1a row placement that had no counterpart in production) + call
// history/lightbox.
// Phase 2: Closed/Paid (read-only) + Unassigned Pool (MIS-only, direct-PATCH
// assign) + the tab bar itself, which starts mattering now that more than
// one built tab can be visible at once.
// Phase 3: Upload (Storage upload + import_jobs polling + upload history)
// and Resolve Unmatched (latest-batch-only, resolve_unmatched_customer RPC
// + best-effort duplicate sweep).
// Phase 4: Overview (KPI tiles + 3 charts + its own independent location
// filter) and Team Performance (date-range presets, full-peer-table vs
// personal-scorecard split). 100% read-only.
// Phase 5 (final): Accounts (location-agnostic flagged-customer list),
// the shared Notes thread, and the Flag/Resolve dialog — plus wiring the
// flag badge/button back into My Customers. Renewals & Collections is
// fully converted once this phase ships.

export const RU_LOCATIONS = [
  { value: 'original', label: 'Mumbai HO' }, // display-only relabel — stored value stays 'original'
  { value: 'gujarat', label: 'Gujarat' },
  { value: 'bangalore', label: 'Bangalore' },
  { value: 'goa', label: 'Goa' },
]

export const RU_CATEGORY_ORDER = ['Platinum', 'Gold', 'Silver']
export const RU_CATEGORY_FREQ = { Platinum: 'Once a Week', Gold: 'Twice a Week', Silver: 'Thrice a Week' }

// Category Breakdown doughnut colors — reuses established accents rather
// than inventing a new palette (Platinum: the app's teal accent, Gold: its
// amber accent, Silver: its neutral grey).
export const RU_CATEGORY_COLORS = { Platinum: '#00d4aa', Gold: '#f0a500', Silver: '#9aa3b2' }

// Unassigned Pool groups by category too, but unlike every other tab, a
// customer with no (recognized) category is grouped last under "No
// Category" rather than dropped — the trailing `null` is that group.
export const RU_UNASSIGNED_CATEGORY_GROUPS = [...RU_CATEGORY_ORDER, null]

// renewals_customer_notes.note_type — author-name tint is the only signal
// of which side a note came from (no per-note pill/badge).
export const RU_NOTE_TYPE_STYLE = {
  crm: { label: 'CRM', color: '#4e9af1' },
  accounts: { label: 'Accounts', color: '#f0a500' },
  system: { label: 'System', color: '#9aa3b2' },
}

// Ordered exactly like production's RU_TABS — drives the tab bar's button
// order. Which of these actually render is the intersection of role
// visibility (visibleTabIds) and which ones are actually built so far.
export const RU_TABS = [
  { id: 'myCustomers', label: 'My Customers' },
  { id: 'closedPaid', label: 'Closed/Paid' },
  { id: 'upload', label: 'Upload' },
  { id: 'unmatched', label: 'Resolve Unmatched' },
  { id: 'unassignedPool', label: 'Unassigned Pool' },
  { id: 'overview', label: 'Overview' },
  { id: 'accounts', label: 'Accounts' },
]

// Ported from _ruVisibleTabIds. MIS/owner gets every tab; a plain crm_persons
// match (full-access or not) gets myCustomers/closedPaid/unmatched/overview
// — NEVER unassignedPool or upload, regardless of full_data_access; Accounts
// is visible to anyone with any access to the module at all.
export function visibleTabIds({ isMIS, crmPerson, isAccounts }) {
  if (isMIS) return RU_TABS.map((t) => t.id)
  const ids = []
  if (crmPerson) ids.push('myCustomers', 'closedPaid', 'unmatched', 'overview')
  if (crmPerson || isAccounts) ids.push('accounts')
  return ids
}

// crm_customers.crm_status — matches the "SCOT Sheet" status list/colors.
// Distinct from crm_customers.status, an internal active/inactive lifecycle
// field that is NOT user-editable from this table.
export const RU_CRM_STATUS_OPTIONS = [
  { value: 'Payment Recieved', color: '#00d4aa' },
  { value: 'Deactivated', color: '#a855f7' },
  { value: 'Patch', color: '#4e9af1' },
  { value: 'Shared Details', color: '#eab308' },
  { value: 'Inactive', color: '#ff5c7c' },
  { value: 'Partial Payment', color: '#9aa3b2' },
]

// collection_calls.not_connected_reason stores the raw value — mapped back
// to a label for the calendar cell's hover tooltip.
export const RU_NOT_CONNECTED_REASON_LABELS = { no_answer: 'No Answer', switched_off: 'Switched Off', call_later: 'Call Later' }

const RU_BUCKET = 'accounts-uploads' // the Excel-upload bucket — see uploadRenewalsFile/fetchUploadHistory
const RU_CALL_ATTACHMENTS_BUCKET = 'call-attachments' // private — see fetchScreenshotBlob
export const RU_CALL_ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024 // also enforced server-side via storage.buckets.file_size_limit
export const RU_CALL_ATTACHMENT_MAX_COUNT = 5 // soft client-side cap — Storage itself has no per-call count limit to enforce this against

// Optional columns for the My Customers table — Billing Name and Action are
// always shown and aren't part of this list. Visibility is a display
// preference only, persisted client-side, not synced server-side.
export const RU_COLUMNS = [
  // This array's order IS the column order on screen: Billing Name, Assigned To, Current Outstanding, Total Outstanding, Received Amount, then the rest.
  { key: 'assigned_to', label: 'Assigned To' },
  { key: 'current_outstanding', label: 'Current Outstanding', align: 'right' },
  { key: 'outstanding', label: 'Total Outstanding', align: 'right' },
  { key: 'recovered_amount', label: 'Received Amount', align: 'right' },
  { key: 'city', label: 'City' },
  { key: 'contact_person', label: 'Contact Person' },
  { key: 'contact_number', label: 'Contact Number' },
  { key: 'frequency', label: 'Frequency' },
  { key: 'last_call', label: 'Last Call' },
  { key: 'crm_status', label: 'Status' },
]
const COLUMNS_STORAGE_KEY = 'ru_my_customers_columns_v1'

export const RU_CALENDAR_DAYS_OPTIONS = [5, 10, 15, 20]
const CALENDAR_DAYS_STORAGE_KEY = 'ru_my_customers_calendar_days_v1'

// Keys with a meaningful order to sort by. Contact Person/Number have none,
// and Frequency is 1:1 with the category a row is already grouped under.
export const RU_SORTABLE_KEYS = new Set([
  'billing_name',
  'outstanding',
  'last_call',
  'crm_status',
  'recovered_amount',
  'current_outstanding',
  'assigned_to',
  'city',
])

// ── Column-visibility prefs (client-side only) ────────────────────────────
export function loadColumnPrefs() {
  try {
    const raw = localStorage.getItem(COLUMNS_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {} // corrupt/blocked storage — fall back to all-visible
  }
}

export function saveColumnPrefs(prefs) {
  try {
    localStorage.setItem(COLUMNS_STORAGE_KEY, JSON.stringify(prefs))
  } catch {
    /* ignore */
  }
}

// Only "assigned_to" is role-conditional — irrelevant noise for a CRM person
// (who only ever sees their own name), but the whole point of the column
// when MIS/full-access is browsing everyone's book at once.
export function isColumnVisible(prefs, key, { isMIS, fullDataAccess }) {
  const pref = prefs[key]
  if (pref !== undefined) return pref
  return key === 'assigned_to' ? isMIS || fullDataAccess : true
}

export function loadCalendarDaysPref() {
  try {
    const raw = parseInt(localStorage.getItem(CALENDAR_DAYS_STORAGE_KEY), 10)
    if (RU_CALENDAR_DAYS_OPTIONS.includes(raw)) return raw
  } catch {
    /* ignore */
  }
  return 10
}

export function saveCalendarDaysPref(n) {
  try {
    localStorage.setItem(CALENDAR_DAYS_STORAGE_KEY, String(n))
  } catch {
    /* ignore */
  }
}

// ── Nav visibility / access resolution ────────────────────────────────────
// Ported from _applyRenewalsNavVisibility. Three independent grant paths:
// MIS-tier (role OR renewals_mis_grants), Accounts-tier (renewals_accounts_access,
// independent of MIS status), and a matching active crm_persons row (own book).
export async function fetchRenewalsAccessSnapshot(currentUser) {
  const rawRole = String(currentUser?.rawRole || currentUser?.role || '').toLowerCase().trim()
  const isRoleMIS = rawRole === 'owner' || rawRole === 'mis'
  const email = currentUser?.email
  let isMIS = isRoleMIS
  let isAccounts = false
  let crmPerson = null
  let fullDataAccess = false

  // Full MIS-tier grant without reclassifying Employee_Dept — some grant-only
  // accounts also have a real crm_persons row (so they can log calls, which
  // requires a crm_persons id), so this is guarded by the ORIGINAL role check
  // (isRoleMIS), not the post-grant isMIS, and must not skip the crm_persons
  // lookup below for them.
  if (!isRoleMIS && email) {
    try {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/renewals_mis_grants?email=ilike.${encodeURIComponent(email)}&select=email&limit=1`,
        { headers: SB_HDRS() }
      )
      const rows = await res.json()
      if (Array.isArray(rows) && rows.length) isMIS = true
    } catch {
      /* treat as not granted */
    }
  }

  // Accounts-tier grant — independent of MIS status (an MIS account could
  // also independently be Accounts-tier).
  if (email) {
    try {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/renewals_accounts_access?email=ilike.${encodeURIComponent(email)}&select=email&limit=1`,
        { headers: SB_HDRS() }
      )
      const rows = await res.json()
      if (Array.isArray(rows) && rows.length) isAccounts = true
    } catch {
      /* treat as not granted */
    }
  }

  if (!isRoleMIS && email) {
    try {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/crm_persons?email=ilike.${encodeURIComponent(email)}&is_active=eq.true&select=id,name,full_data_access,location&limit=1`,
        { headers: SB_HDRS() }
      )
      const rows = await res.json()
      if (Array.isArray(rows) && rows.length) {
        crmPerson = rows[0]
        fullDataAccess = !!crmPerson.full_data_access
      }
    } catch {
      /* treat as no match — nav item just won't show */
    }
  }

  let allowedLocations
  if (isMIS) {
    allowedLocations = RU_LOCATIONS.map((l) => l.value)
  } else {
    const granted = new Set()
    if (crmPerson?.location) granted.add(crmPerson.location)
    if (email) {
      try {
        const res = await fetch(
          `${SUPABASE_URL}/rest/v1/renewals_location_access?email=ilike.${encodeURIComponent(email)}&select=location`,
          { headers: SB_HDRS() }
        )
        const rows = await res.json()
        if (Array.isArray(rows)) rows.forEach((r) => r.location && granted.add(r.location))
      } catch {
        /* treat as no extra grants */
      }
    }
    allowedLocations = granted.size ? RU_LOCATIONS.map((l) => l.value).filter((v) => granted.has(v)) : ['original']
  }

  return { isMIS, isAccounts, crmPerson, fullDataAccess, allowedLocations }
}

// ── Pagination helper — Range-header batching past PostgREST's default cap,
// same local pattern every other module keeps its own copy of (e.g.
// lib/smartFleet.js's fetchAllLeads) — a location like Goa runs to ~1000
// customers, which a single request would silently truncate. ────────────
async function fetchAllRows(url, pageSize = 1000) {
  const rows = []
  let offset = 0
  while (true) {
    const res = await fetch(url, {
      headers: { ...SB_HDRS(), 'Range-Unit': 'items', Range: `${offset}-${offset + pageSize - 1}` },
    })
    if (res.status === 416) break // offset landed exactly on the end of a full multiple of pageSize
    if (!res.ok) throw new Error('HTTP ' + res.status)
    const page = await res.json()
    rows.push(...page)
    if (page.length < pageSize) break
    offset += pageSize
  }
  return rows
}

// MIS/owner or a full_data_access CRM person see every customer across every
// CRM person; a regular CRM person only sees their own assigned book.
function scopeQuery({ isMIS, fullDataAccess, crmPersonId }) {
  return isMIS || fullDataAccess || !crmPersonId ? '' : `&assigned_crm_person_id=eq.${crmPersonId}`
}

function callScopeQuery({ isMIS, fullDataAccess, crmPersonId }) {
  return isMIS || fullDataAccess || !crmPersonId ? '' : `&crm_customers.assigned_crm_person_id=eq.${crmPersonId}`
}

// ── My Customers fetchers ──────────────────────────────────────────────────
export async function fetchMyCustomers({ location, isMIS, fullDataAccess, crmPersonId }) {
  const scope = scopeQuery({ isMIS, fullDataAccess, crmPersonId })
  return fetchAllRows(
    `${SUPABASE_URL}/rest/v1/crm_customers?select=*&order=billing_name.asc&location=eq.${encodeURIComponent(location)}${scope}`
  )
}

export async function fetchLatestOutstandingSnapshots(location) {
  return fetchAllRows(
    `${SUPABASE_URL}/rest/v1/latest_outstanding_snapshots?location=eq.${encodeURIComponent(location)}&select=customer_id,grand_total`
  )
}

// Filtered by location (+ person scope) via the embedded crm_customers
// relation rather than an IN-list of customer_id — an IN-list breaks past
// ~1000 customers (Goa-scale) with an opaque 400 from the URL-length limit.
export async function fetchLatestCollectionCalls({ location, isMIS, fullDataAccess, crmPersonId }) {
  const scope = callScopeQuery({ isMIS, fullDataAccess, crmPersonId })
  return fetchAllRows(
    `${SUPABASE_URL}/rest/v1/latest_collection_calls?select=customer_id,call_date,connected,crm_customers!inner(location)&crm_customers.location=eq.${encodeURIComponent(location)}${scope}`
  )
}

export async function fetchCrmPersons(location) {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/crm_persons?is_active=eq.true&location=eq.${encodeURIComponent(location)}&select=id,name&order=name.asc`,
    { headers: SB_HDRS() }
  )
  if (!res.ok) throw new Error('crm_persons: HTTP ' + res.status)
  return res.json()
}

// Scoped to the current working-day window only — never the whole history —
// so this stays fast regardless of how far back a person's call log goes.
export async function fetchCalendarCalls({ location, isMIS, fullDataAccess, crmPersonId, start, end }) {
  const scope = callScopeQuery({ isMIS, fullDataAccess, crmPersonId })
  return fetchAllRows(
    `${SUPABASE_URL}/rest/v1/collection_calls?select=customer_id,call_date,connected,conversation_notes,not_connected_reason,crm_customers!inner(location)&crm_customers.location=eq.${encodeURIComponent(location)}${scope}&call_date=gte.${start}&call_date=lte.${end}&order=call_date.asc`
  )
}

export function mergeCustomerRows(customers, snapshots, calls) {
  const snapMap = new Map(snapshots.map((s) => [s.customer_id, s]))
  const callMap = new Map(calls.map((c) => [c.customer_id, c]))
  return customers.map((c) => ({ ...c, _snapshot: snapMap.get(c.id) || null, _lastCall: callMap.get(c.id) || null }))
}

// CRM only calls customers who actually owe money — a customer with no
// snapshot at all (never uploaded) or a latest grand_total of 0 (paid up)
// no longer belongs here. Zero-balance customers move to Closed/Paid
// (Phase 2); a never-uploaded customer isn't in either tab.
export function filterCallableCustomers(customers) {
  return customers.filter((c) => c._snapshot && Number(c._snapshot.grand_total) > 0)
}

// MIS/owner-only filter — irrelevant/'' for a CRM person, who's already
// scoped to their own book by the fetch itself.
export function filterByAssignedTo(customers, assignedToFilter) {
  if (!assignedToFilter) return customers
  return customers.filter((c) =>
    assignedToFilter === '__unassigned__' ? !c.assigned_crm_person_id : c.assigned_crm_person_id === assignedToFilter
  )
}

export function filterBySearch(rows, search, field = 'billing_name') {
  const q = search.trim().toLowerCase()
  if (!q) return rows
  return rows.filter((r) => (r[field] || '').toLowerCase().includes(q))
}

// ── Pure derivations ───────────────────────────────────────────────────────
// grand_total comes from the latest snapshot (import-driven); recovered_amount
// is a DB-trigger-maintained derived total (SUM of collection_calls.
// amount_recovered for this customer). Current Outstanding itself is not
// stored anywhere — cheap to derive live from the two source values.
export function currentOutstandingValue(c) {
  if (!c._snapshot) return null
  return Number(c._snapshot.grand_total) - Number(c.recovered_amount || 0)
}

export function lastCallText(c) {
  const lastCall = c._lastCall
  return lastCall && lastCall.call_date
    ? `${lastCall.call_date} · ${lastCall.connected ? 'Connected' : 'Not connected'}`
    : 'Never called'
}

export function assignedPersonName(c, persons) {
  if (!c.assigned_crm_person_id) return null // truly unassigned
  const person = persons.find((p) => p.id === c.assigned_crm_person_id)
  return person ? person.name : '(inactive person)' // id set but no longer an active crm_persons row
}

export function sortValue(key, c, persons) {
  switch (key) {
    case 'billing_name':
      return c.billing_name || ''
    case 'outstanding':
      return c._snapshot ? Number(c._snapshot.grand_total) : -Infinity
    case 'last_call':
      return (c._lastCall && c._lastCall.call_date) || ''
    case 'crm_status':
      return c.crm_status || ''
    case 'recovered_amount':
      return Number(c.recovered_amount || 0)
    case 'current_outstanding': {
      const v = currentOutstandingValue(c)
      return v === null ? -Infinity : v
    }
    case 'assigned_to':
      return assignedPersonName(c, persons) || ''
    case 'city':
      return c.city || ''
    default:
      return ''
  }
}

// Stable tiebreak, always ascending by name regardless of the primary
// column's direction.
export function myCustomersComparator(key, dir, persons) {
  return (a, b) => {
    const av = sortValue(key, a, persons)
    const bv = sortValue(key, b, persons)
    const cmp = typeof av === 'number' && typeof bv === 'number' ? av - bv : String(av).localeCompare(String(bv))
    return (cmp !== 0 ? cmp * dir : 0) || a.billing_name.localeCompare(b.billing_name)
  }
}

// Category-grouped (Platinum/Gold/Silver) sections, each independently
// sorted — a category with no rows is dropped entirely, matching production.
export function groupByCategory(customers, sortKey, sortDir, persons) {
  return RU_CATEGORY_ORDER.map((category) => {
    const inCat = customers.filter((c) => c.category === category)
    if (!inCat.length) return null
    const sorted = [...inCat].sort(myCustomersComparator(sortKey, sortDir, persons))
    return { category, freq: RU_CATEGORY_FREQ[category], rows: sorted }
  }).filter(Boolean)
}

// ── Calendar date math — Sunday is never a working day ────────────────────
export function dateStr(d) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function todayStr() {
  return dateStr(new Date())
}

// Never use toISOString() for this — it converts to UTC, which silently
// shifts the date backward by one day for any timezone ahead of UTC (e.g.
// IST), turning the working-day loops below into infinite loops.
export function addDays(dateString, days) {
  const d = new Date(dateString + 'T00:00:00')
  d.setDate(d.getDate() + days)
  return dateStr(d)
}

export function isSunday(dateString) {
  return new Date(dateString + 'T00:00:00').getDay() === 0
}

// Steps n working days (Sundays skipped) from dateString; negative n steps backward.
export function addWorkingDays(dateString, n) {
  let d = dateString
  const step = n < 0 ? -1 : 1
  let remaining = Math.abs(n)
  while (remaining > 0) {
    d = addDays(d, step)
    if (!isSunday(d)) remaining--
  }
  return d
}

// Sunday has no working-day column, so an anchor that lands on one snaps back to Saturday.
export function latestWorkingDay(dateString) {
  return isSunday(dateString) ? addWorkingDays(dateString, -1) : dateString
}

export function calendarDateRange(windowEnd, workingDays) {
  const end = latestWorkingDay(windowEnd || todayStr())
  const start = addWorkingDays(end, -(workingDays - 1))
  return { start, end }
}

// Newest-first (today/latest leftmost, oldest rightmost) — the single place
// this ordering is decided.
export function calendarDateList(windowEnd, workingDays) {
  const { start, end } = calendarDateRange(windowEnd, workingDays)
  const dates = []
  let d = start
  while (d <= end) {
    if (!isSunday(d)) dates.push(d)
    d = addDays(d, 1)
  }
  return dates.reverse()
}

// ── Writes ─────────────────────────────────────────────────────────────────
export async function updateCustomerField(customerId, field, value) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/crm_customers?id=eq.${customerId}`, {
    method: 'PATCH',
    headers: SB_HDRS_MIN(),
    body: JSON.stringify({ [field]: value || null }),
  })
  if (!res.ok) throw new Error('HTTP ' + res.status)
}

export async function updateCustomerStatus(customerId, value) {
  return updateCustomerField(customerId, 'crm_status', value)
}

// Category decides which section of the My Customers list a row lives
// under, so it carries calling_frequency along with it (Platinum/Gold/Silver
// -> frequency mapping). Returns the derived calling_frequency so the caller
// can update its local cache without a refetch.
export async function updateCustomerCategory(customerId, category) {
  const calling_frequency = category ? RU_CATEGORY_FREQ[category] : null
  const res = await fetch(`${SUPABASE_URL}/rest/v1/crm_customers?id=eq.${customerId}`, {
    method: 'PATCH',
    headers: SB_HDRS_MIN(),
    body: JSON.stringify({ category: category || null, calling_frequency }),
  })
  if (!res.ok) throw new Error('HTTP ' + res.status)
  return calling_frequency
}

// SECURITY DEFINER RPC, not a direct PATCH — a plain PATCH hits crm_customers'
// RLS requirement that the row remain SELECT-visible to the caller after the
// write, which a hand-away update can never satisfy.
export async function reassignCustomer({ customerId, newPersonId }) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/reassign_crm_customer`, {
    method: 'POST',
    headers: SB_HDRS_JSON(),
    body: JSON.stringify({ p_customer_id: customerId, p_new_person_id: newPersonId }),
  })
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}))
    throw new Error(errBody.message || 'HTTP ' + res.status)
  }
}

// ── Call logging + screenshot attachments (Phase 1b) ──────────────────────

// Shared entrypoint for both the file picker and clipboard paste — mirrors
// _ruAddCallScreenshotFiles. Pure (aside from createObjectURL, a browser API
// with no React/DOM dependency) so both entry points can call it identically.
// Returns validation messages instead of alerting directly — the caller
// (CallLogPanel, which is what's actually on screen) decides how to surface them.
export function validateScreenshotFiles(existingFiles, incoming) {
  const next = [...existingFiles]
  const errors = []
  for (const file of incoming) {
    if (next.length >= RU_CALL_ATTACHMENT_MAX_COUNT) {
      errors.push(`Up to ${RU_CALL_ATTACHMENT_MAX_COUNT} screenshots per call — remove one before adding more.`)
      break
    }
    if (!file.type.startsWith('image/')) {
      errors.push('Please choose an image file.')
      continue
    }
    if (file.size > RU_CALL_ATTACHMENT_MAX_BYTES) {
      errors.push('Image is too large — max 5MB.')
      continue
    }
    next.push({ file, blobUrl: URL.createObjectURL(file) })
  }
  return { files: next, errors }
}

// Ported from ruSaveCall's insert. amountRecovered/notConnectedReason are
// only meaningful for their respective Connected/Not-Connected branch —
// callers (CallLogPanel) already enforce that split before calling this.
export async function submitCall({ customerId, calledBy, callDate, connected, amountRecovered, notes, notConnectedReason }) {
  const payload = { customer_id: customerId, called_by: calledBy, call_date: callDate, connected }
  if (amountRecovered !== null && amountRecovered !== undefined) payload.amount_recovered = amountRecovered
  payload.conversation_notes = notes || null
  if (!connected) payload.not_connected_reason = notConnectedReason

  const res = await fetch(`${SUPABASE_URL}/rest/v1/collection_calls`, {
    method: 'POST',
    headers: SB_HDRS_REPR(),
    body: JSON.stringify(payload),
  })
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}))
    throw new Error(errBody.message || 'HTTP ' + res.status)
  }
  const [savedCall] = await res.json()
  return savedCall
}

// Path convention: <customer_id>/<timestamp><disambiguator>_<safeName> — the
// leading customer_id folder segment is what call-attachments' storage RLS
// keys off via storage.foldername(name). `disambiguator` disambiguates
// several files uploaded for the same call in a tight loop (Date.now() alone
// isn't guaranteed unique across a same-millisecond back-to-back upload).
// Uses fetch() (not old-portal's raw XHR) — same technique already
// established by lib/fms.js's uploadFmsProof for this project's own storage
// uploads.
export async function uploadCallScreenshot(customerId, file, disambiguator = '') {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
  const path = `${customerId}/${Date.now()}${disambiguator}_${safeName}`
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${RU_CALL_ATTACHMENTS_BUCKET}/${encodeURIComponent(path)}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${getAuthToken()}`,
      'Content-Type': file.type || 'application/octet-stream',
      'x-upsert': 'false',
    },
    body: file,
  })
  if (!res.ok) throw new Error('Screenshot upload: HTTP ' + res.status)
  return path
}

// Uploads sequentially (not parallel) — a failure partway through still
// leaves the earlier files uploaded — then links every successfully-uploaded
// path to the call in a single batch insert.
export async function uploadCallAttachments(customerId, callId, files) {
  const paths = []
  for (let i = 0; i < files.length; i++) {
    paths.push(await uploadCallScreenshot(customerId, files[i], `_${i}`))
  }
  const res = await fetch(`${SUPABASE_URL}/rest/v1/call_attachments`, {
    method: 'POST',
    headers: SB_HDRS_MIN(),
    body: JSON.stringify(paths.map((screenshot_url) => ({ call_id: callId, screenshot_url }))),
  })
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}))
    throw new Error(errBody.message || 'HTTP ' + res.status)
  }
}

// Ported from ruRefreshCustomerRow — a real refetch after logging a call,
// not a locally-guessed value.
export async function fetchLatestCallForCustomer(customerId) {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/latest_collection_calls?customer_id=eq.${customerId}&select=customer_id,call_date,connected`,
    { headers: SB_HDRS() }
  )
  if (!res.ok) throw new Error('HTTP ' + res.status)
  const rows = await res.json()
  return rows[0] || null
}

// Ported from _ruLoadCustomerCallHistory — one query, using an embedded
// relation to pull each call's attachment paths together with it rather
// than a separate round-trip per call.
export async function fetchCustomerCallHistory(customerId) {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/collection_calls?customer_id=eq.${customerId}&select=call_date,connected,not_connected_reason,conversation_notes,amount_recovered,call_attachments(screenshot_url)&order=call_date.desc,created_at.desc&limit=50`,
    { headers: SB_HDRS() }
  )
  if (!res.ok) throw new Error('HTTP ' + res.status)
  return res.json()
}

// call-attachments is a PRIVATE bucket — a plain <img src> can't
// authenticate, so every image goes through this same authenticated fetch
// every other API call in this file uses. Returns a Blob; turning it into an
// object URL (and caching/revoking it) is a browser-object-lifecycle concern
// left to the caller (see hooks/useScreenshotCache.js).
export async function fetchScreenshotBlob(path) {
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${RU_CALL_ATTACHMENTS_BUCKET}/${encodeURIComponent(path)}`, {
    headers: SB_HDRS(),
  })
  if (!res.ok) throw new Error('HTTP ' + res.status)
  return res.blob()
}

// ── Closed/Paid + Unassigned Pool (Phase 2) ────────────────────────────────

// Runs an IN-list query over `ids` in chunks small enough that the built URL
// stays well clear of the API gateway's length limit, then merges the
// results — ported from _ruFetchInIdChunks. A single request with ~1000
// UUIDs (Goa-scale) produces a 37,000+ character URL that gets rejected with
// a blank 400 before it's even parsed. `buildUrl` receives one chunk's ids
// pre-joined with commas.
export async function fetchRowsInIdChunks(buildUrl, ids, chunkSize = 150) {
  const chunks = []
  for (let i = 0; i < ids.length; i += chunkSize) chunks.push(ids.slice(i, i + chunkSize))
  const results = await Promise.all(
    chunks.map(async (chunk) => {
      const res = await fetch(buildUrl(chunk.join(',')), { headers: SB_HDRS() })
      if (!res.ok) throw new Error('HTTP ' + res.status)
      return res.json()
    })
  )
  return results.flat()
}

// history: one customer's full snapshot rows, ascending by date, all with
// grand_total already confirmed 0 at the latest point. Walks back from the
// latest row while still 0 to find where the current zero-streak began —
// "date closed" is that transition point, not just "whatever the latest
// snapshot happens to be dated", so a customer sitting at 0 for months still
// shows the date they actually closed, not today's import date.
export function deriveClosedInfo(history) {
  if (!history.length) return { closedDate: null, priorOutstanding: null }
  let i = history.length - 1
  while (i > 0 && Number(history[i - 1].grand_total) === 0) i--
  const priorRow = i > 0 ? history[i - 1] : null
  return {
    closedDate: history[i].snapshot_date,
    priorOutstanding: priorRow ? Number(priorRow.grand_total) : null,
  }
}

// Ported from loadRenewalsClosedPaid — narrows to the zero-balance subset
// FIRST (via the already-fetched latest snapshots), then fetches full
// history only for that (usually much smaller) set, not the whole book.
export async function fetchClosedPaid({ location, isMIS, fullDataAccess, crmPersonId }) {
  const scope = scopeQuery({ isMIS, fullDataAccess, crmPersonId })
  const customers = await fetchAllRows(
    `${SUPABASE_URL}/rest/v1/crm_customers?select=id,billing_name,category,assigned_crm_person_id&order=billing_name.asc&location=eq.${encodeURIComponent(location)}${scope}`
  )
  if (!customers.length) return []

  const snaps = await fetchLatestOutstandingSnapshots(location)
  const snapMap = new Map(snaps.map((s) => [s.customer_id, s]))
  const closedIds = customers.filter((c) => {
    const snap = snapMap.get(c.id)
    return snap && Number(snap.grand_total) === 0
  }).map((c) => c.id)
  if (!closedIds.length) return []

  // closedIds is an arbitrary, precise subset — unlike the snapshot query
  // above it can't be replaced by a location filter (that would pull in
  // every still-open customer's full history too), so it still needs an
  // IN-list.
  const history = await fetchRowsInIdChunks(
    (idsStr) =>
      `${SUPABASE_URL}/rest/v1/outstanding_snapshots?customer_id=in.(${idsStr})&select=customer_id,snapshot_date,grand_total&order=customer_id.asc,snapshot_date.asc`,
    closedIds
  )
  const historyByCustomer = new Map()
  history.forEach((row) => {
    if (!historyByCustomer.has(row.customer_id)) historyByCustomer.set(row.customer_id, [])
    historyByCustomer.get(row.customer_id).push(row)
  })

  const customerById = new Map(customers.map((c) => [c.id, c]))
  return closedIds.map((id) => {
    const info = deriveClosedInfo(historyByCustomer.get(id) || [])
    return { ...customerById.get(id), _closedDate: info.closedDate, _priorOutstanding: info.priorOutstanding }
  })
}

// Most recently closed first within each category — the ones worth a fresh
// look first. A category with no rows is dropped entirely.
export function groupClosedPaidByCategory(customers) {
  return RU_CATEGORY_ORDER.map((category) => {
    const inCat = customers.filter((c) => c.category === category)
    if (!inCat.length) return null
    const sorted = [...inCat].sort((a, b) => (b._closedDate || '').localeCompare(a._closedDate || ''))
    return { category, rows: sorted }
  }).filter(Boolean)
}

// Ported from loadRenewalsUnassignedPool. Zero balance means already paid
// off (belongs in Closed/Paid, nothing to assign anyone to collect); no
// snapshot at all is a different, still-shown "unknown" state.
export async function fetchUnassignedPool(location) {
  const customers = await fetchAllRows(
    `${SUPABASE_URL}/rest/v1/crm_customers?assigned_crm_person_id=is.null&select=id,billing_name,city,contact_person,contact_number,category&order=billing_name.asc&location=eq.${encodeURIComponent(location)}`
  )
  if (!customers.length) return []

  const snaps = await fetchLatestOutstandingSnapshots(location)
  const snapMap = new Map(snaps.map((s) => [s.customer_id, s]))
  return customers
    .map((c) => ({ ...c, _snapshot: snapMap.get(c.id) || null }))
    .filter((c) => !c._snapshot || Number(c._snapshot.grand_total) > 0)
}

// Highest outstanding first within each group — those are the most urgent to
// get assigned; a customer with no snapshot yet sorts to the bottom.
// Uncategorized customers form their own trailing group, not dropped.
export function groupUnassignedByCategory(customers) {
  return RU_UNASSIGNED_CATEGORY_GROUPS.map((category) => {
    const inCat = customers.filter((c) => (c.category || null) === category)
    if (!inCat.length) return null
    const sorted = [...inCat].sort((a, b) => {
      const aTotal = a._snapshot ? Number(a._snapshot.grand_total) : -Infinity
      const bTotal = b._snapshot ? Number(b._snapshot.grand_total) : -Infinity
      return bTotal - aTotal
    })
    return { category, freq: category ? RU_CATEGORY_FREQ[category] : null, rows: sorted }
  }).filter(Boolean)
}

// Direct PATCH, NOT the reassign_crm_customer RPC — the asymmetry is real,
// not an oversight: RLS only blocks a hand-AWAY update's post-write
// visibility (see reassignCustomer's comment), and assigning FROM the
// unassigned pool is always a hand-IN, so a plain PATCH already satisfies
// crm_customers' RLS here.
export async function assignUnassignedCustomer(customerId, personId) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/crm_customers?id=eq.${customerId}`, {
    method: 'PATCH',
    headers: SB_HDRS_MIN(),
    body: JSON.stringify({ assigned_crm_person_id: personId, is_active_calling: true }),
  })
  if (!res.ok) throw new Error('HTTP ' + res.status)
}

// Cheap exact count via PostgREST's Content-Range header, no rows fetched —
// ported from _ruCount/_ruRefreshUnassignedPoolBadge. Deliberately counts
// EVERY unassigned row (no zero-balance filter) — production's own tab-button
// badge is a two-tier approximation: this cheap count on login/location
// switch, corrected down to the precise post-filter count once the
// Unassigned Pool tab is actually opened (see fetchUnassignedPool). Not a
// bug to reconcile — replicated faithfully.
export async function fetchUnassignedPoolCount(location) {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/crm_customers?assigned_crm_person_id=is.null&location=eq.${encodeURIComponent(location)}&select=id`,
    { method: 'HEAD', headers: { ...SB_HDRS(), Prefer: 'count=exact' } }
  )
  const range = res.headers.get('content-range') || ''
  const total = range.split('/')[1]
  return total && total !== '*' ? parseInt(total, 10) : 0
}

// ── Upload (Phase 3) ───────────────────────────────────────────────────────
export function isValidExcelFile(file) {
  return /\.xlsx?$/i.test(file.name)
}

// Path convention: 'original' gets NO folder (bucket root, matching every
// upload that predates locations existing); every other location gets
// `<location>/<timestamp>_<safeName>`. Each path segment is encoded
// separately, not the joined path — encoding the whole thing would escape
// the folder-separating "/" itself, which the server-side trigger's
// split_part() needs literal to parse the location back out. Uses fetch()
// (not old-portal's raw XHR), matching the technique already established by
// uploadCallScreenshot/lib/fms.js's uploadFmsProof. Returns the storage path
// used, needed to poll import_jobs for this exact upload.
export async function uploadRenewalsFile(file, location) {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
  const path = location === 'original' ? `${Date.now()}_${safeName}` : `${location}/${Date.now()}_${safeName}`
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${RU_BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${getAuthToken()}`,
      'Content-Type': file.type || 'application/octet-stream',
      'x-upsert': 'false',
    },
    body: file,
  })
  if (!res.ok) throw new Error('Storage upload: HTTP ' + res.status)
  return path
}

// Polled directly instead of diffing row counts — the pipeline upserts
// (same customer + same date = update, not insert), so re-processing the
// same file never changes counts even on a fully successful run.
export async function fetchImportJob(filePath) {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/import_jobs?file_path=eq.${encodeURIComponent(filePath)}&order=created_at.desc&limit=1`,
    { headers: SB_HDRS() }
  )
  if (!res.ok) throw new Error('HTTP ' + res.status)
  const rows = await res.json()
  return rows[0] || null
}

// Reads from Supabase Storage's list-objects endpoint, not a database table.
// Scoped to the CURRENT shared location (not the separate upload-target
// selection) — 'original' uploads sit at the bucket root, every other
// location has its own subfolder. Listing the root also surfaces each
// location's own subfolder as a pseudo-entry (id: null, no created_at) —
// only relevant for 'original', since the other locations' folders never
// contain a further nested folder.
export async function fetchUploadHistory(location) {
  const isOriginal = location === 'original'
  const prefix = isOriginal ? '' : `${location}/`
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/list/${RU_BUCKET}`, {
    method: 'POST',
    headers: SB_HDRS_JSON(),
    body: JSON.stringify({ prefix, limit: 20, sortBy: { column: 'created_at', order: 'desc' } }),
  })
  if (!res.ok) throw new Error('HTTP ' + res.status)
  let files = await res.json()
  if (isOriginal && Array.isArray(files)) files = files.filter((f) => f.id)
  return Array.isArray(files) ? files : []
}

// ── Resolve Unmatched (Phase 3) ─────────────────────────────────────────────
// Only names from the most recent upload count as "current" — a name that
// was unresolved in an older upload and never reappeared since isn't part of
// this period's outstanding at all, just stale backlog.
export async function fetchLatestUnmatchedBatchDate(location) {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/unmatched_import_names?select=import_batch_date&location=eq.${encodeURIComponent(location)}&order=import_batch_date.desc&limit=1`,
    { headers: SB_HDRS() }
  )
  if (!res.ok) throw new Error('unmatched_import_names: HTTP ' + res.status)
  const [row] = await res.json()
  return row?.import_batch_date || null
}

// latest_unmatched_import_names is a view — one row per raw_name (its most
// recent still-unresolved occurrence). Not paginated (unlike crm_customers/
// snapshots) — this never approaches PostgREST's default row cap.
export async function fetchUnmatchedNames({ location, latestBatchDate }) {
  const batchFilter = latestBatchDate ? `&import_batch_date=eq.${latestBatchDate}` : ''
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/latest_unmatched_import_names?order=grand_total.desc&select=*&location=eq.${encodeURIComponent(location)}${batchFilter}`,
    { headers: SB_HDRS() }
  )
  if (!res.ok) throw new Error('latest_unmatched_import_names: HTTP ' + res.status)
  return res.json()
}

// Returns the new customer's uuid directly (not wrapped) — resolving the
// unmatched_import_names row identified by unmatchedId itself happens
// entirely server-side inside this RPC.
export async function resolveUnmatchedCustomer({ unmatchedId, personId, category }) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/resolve_unmatched_customer`, {
    method: 'POST',
    headers: SB_HDRS_JSON(),
    body: JSON.stringify({ p_unmatched_id: unmatchedId, p_person_id: personId, p_category: category }),
  })
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}))
    throw new Error(errBody.message || 'HTTP ' + res.status)
  }
  return res.json()
}

// Sweeps every OTHER still-unresolved row sharing this raw_name (stale
// duplicates left over from a prior batch, back when this name was already
// pending) so they don't linger as orphaned unresolved entries once the
// current one is handled. Scoped to the same location as the row just
// resolved — raw_name alone isn't unique across locations (two different
// locations can each have a real, independently-unresolved customer that
// happens to share a billing name). Best-effort: the primary action has
// already succeeded by the time this runs, so a failure here is swallowed,
// never surfaced to the caller.
export async function sweepUnmatchedDuplicates({ rawName, location, resolvedCustomerId }) {
  try {
    const body = { resolved: true }
    if (resolvedCustomerId) body.resolved_customer_id = resolvedCustomerId
    await fetch(
      `${SUPABASE_URL}/rest/v1/unmatched_import_names?raw_name=eq.${encodeURIComponent(rawName)}&location=eq.${encodeURIComponent(location)}&resolved=eq.false`,
      { method: 'PATCH', headers: SB_HDRS_MIN(), body: JSON.stringify(body) }
    )
  } catch {
    /* best-effort — the primary assign already succeeded */
  }
}

// ── Overview + Team Performance (Phase 4) — 100% read-only ─────────────────

// Compact Indian-numbering format (₹1.52 Cr / ₹68.23 L) for headline KPI
// figures — a dense fully-expanded comma-grouped number is harder to scan at
// a glance than a rounded one. Only for display tiles like this; anywhere a
// value needs to be read/edited precisely should keep using plain
// toLocaleString('en-IN') instead.
export function formatIndianCompact(n) {
  const value = Number(n || 0)
  const abs = Math.abs(value)
  if (abs >= 1e7) return `₹${(value / 1e7).toFixed(2)} Cr`
  if (abs >= 1e5) return `₹${(value / 1e5).toFixed(2)} L`
  return `₹${value.toLocaleString('en-IN')}`
}

// Month-over-month trend indicator (get_renewals_overview's *_prev_month
// fields). `kind` distinguishes which direction counts as "good" — inverted
// between the two tile families: for an outstanding balance, a DECREASE is
// good; for a received amount, an INCREASE is good. Returns null when
// there's nothing meaningful to compare against (no previous value, or
// previous is 0 — percentage change against a zero base is undefined, not
// "infinite good"), or when the two values are equal.
export function computeTrend(current, previous, kind) {
  const cur = Number(current)
  const prev = Number(previous)
  if (!Number.isFinite(prev) || prev === 0 || !Number.isFinite(cur)) return null
  const pct = ((cur - prev) / prev) * 100
  if (!Number.isFinite(pct) || pct === 0) return null
  const isUp = pct > 0
  const isGood = kind === 'outstanding' ? !isUp : isUp
  return { pct: Math.abs(pct), isUp, isGood }
}

export async function fetchRenewalsOverview({ crmPersonId, fullDataAccess, location }) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/get_renewals_overview`, {
    method: 'POST',
    headers: SB_HDRS_JSON(),
    body: JSON.stringify({ p_crm_person_id: crmPersonId, p_full_access: fullDataAccess, p_location: location }),
  })
  if (!res.ok) throw new Error('HTTP ' + res.status)
  return res.json()
}

export const RU_TEAM_PERF_PRESETS = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: '7d', label: 'Last 7 Days' },
  { value: 'lastMonth', label: 'Last Month' },
  { value: '3m', label: 'Last 3 Months' },
  { value: 'mtd', label: 'Month to Date' },
  { value: 'custom', label: 'Custom' },
]

// IST = UTC+5:30 — every preset is computed against the IST calendar date,
// not the browser's local date.
function ruFmtDate(d) {
  const ist = new Date(d.getTime() + (5 * 60 + 30) * 60000)
  return ist.toISOString().split('T')[0]
}

// Ported from _ruTeamPerfRange exactly, including '3m''s reliance on plain
// setMonth() arithmetic — if the current day-of-month doesn't exist 3
// months back, JS rolls it into the next month. Not "fixed" here either.
export function teamPerfDateRange(preset) {
  const now = new Date()
  const istNow = new Date(now.getTime() + (5 * 60 + 30) * 60000)
  const today = new Date(istNow.toISOString().split('T')[0] + 'T00:00:00.000Z')
  let start = today
  let end = today

  if (preset === 'today') {
    start = today
    end = today
  } else if (preset === 'yesterday') {
    start = new Date(today)
    start.setDate(start.getDate() - 1)
    end = new Date(start)
  } else if (preset === '7d') {
    start = new Date(today)
    start.setDate(start.getDate() - 7)
    end = today
  } else if (preset === 'lastMonth') {
    const firstOfThisMonth = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1))
    end = new Date(firstOfThisMonth)
    end.setDate(end.getDate() - 1)
    start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), 1))
  } else if (preset === '3m') {
    start = new Date(today)
    start.setMonth(start.getMonth() - 3)
    end = today
  } else if (preset === 'mtd') {
    start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1))
    end = today
  }
  return { start: ruFmtDate(start), end: ruFmtDate(end) }
}

// p_crm_person_id: null for isMIS/fullDataAccess (full peer comparison
// table), the person's own id otherwise (their single row only) — same
// null-means-unscoped convention as get_renewals_overview. Re-sorted on
// every fetch (not once on load) so each date-range refresh re-ranks
// against that range's own numbers: received_amount desc, calls_count desc
// as tiebreaker, not alphabetical by name.
export async function fetchTeamPerformance({ crmPersonId, isMIS, fullDataAccess, location, start, end }) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/get_renewals_team_performance`, {
    method: 'POST',
    headers: SB_HDRS_JSON(),
    body: JSON.stringify({
      p_crm_person_id: isMIS || fullDataAccess ? null : crmPersonId,
      p_full_access: fullDataAccess,
      p_location: location,
      p_start: start,
      p_end: end,
    }),
  })
  if (!res.ok) throw new Error('HTTP ' + res.status)
  const data = await res.json()
  return (data || []).slice().sort((a, b) => {
    const amtDiff = Number(b.received_amount || 0) - Number(a.received_amount || 0)
    if (amtDiff !== 0) return amtDiff
    return Number(b.calls_count || 0) - Number(a.calls_count || 0)
  })
}

// ── Shared notes thread (Phase 5) — renewals_customer_notes. Deliberately
// generic: any caller just passes a customer id, so the exact same
// functions can serve multiple call sites even though the Accounts detail
// modal is the only one that actually exists today. ────────────────────────
export async function fetchCustomerNotes(customerId) {
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/renewals_customer_notes?customer_id=eq.${customerId}&select=*&order=created_at.asc`, {
      headers: SB_HDRS(),
    })
    return res.ok ? await res.json() : []
  } catch {
    return []
  }
}

// note_type reflects the ADDER's own Accounts-tier status at the moment
// they post — not the customer's or the flag's state. An MIS user who
// isn't also Accounts-tier is tagged 'crm', same as a plain CRM person.
export async function addCustomerNote({ customerId, note, isAccounts }) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/add_customer_note`, {
    method: 'POST',
    headers: SB_HDRS_JSON(),
    body: JSON.stringify({ p_customer_id: customerId, p_note: note, p_note_type: isAccounts ? 'accounts' : 'crm' }),
  })
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}))
    throw new Error(errBody.message || 'HTTP ' + res.status)
  }
}

// ── Flag / Resolve / Delete (Phase 5) — neither RPC ever touches
// assigned_crm_person_id — flagging/resolving is a parallel status, not a
// reassignment. ─────────────────────────────────────────────────────────────
export async function flagCustomerToAccounts({ customerId, note }) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/flag_customer_to_accounts`, {
    method: 'POST',
    headers: SB_HDRS_JSON(),
    body: JSON.stringify({ p_customer_id: customerId, p_note: note }),
  })
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}))
    throw new Error(errBody.message || 'HTTP ' + res.status)
  }
}

export async function resolveAccountsFlag({ customerId, note }) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/resolve_accounts_flag`, {
    method: 'POST',
    headers: SB_HDRS_JSON(),
    body: JSON.stringify({ p_customer_id: customerId, p_note: note }),
  })
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}))
    throw new Error(errBody.message || 'HTTP ' + res.status)
  }
}

// Fully wipes the flag + its notes — distinct from Resolve, which keeps
// both as history. Never touches assigned_crm_person_id/category/location,
// so the customer is untouched in My Customers; that tab's flag badge
// reverts to unflagged simply because accounts_flag_status is back to
// null, not because of any special-case logic on that side. Server-side
// gated to MIS or the original flagger — canDeleteAccountsFlag below
// mirrors that gate client-side, doesn't rely on it alone.
export async function deleteAccountsFlag(customerId) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/delete_accounts_flag`, {
    method: 'POST',
    headers: SB_HDRS_JSON(),
    body: JSON.stringify({ p_customer_id: customerId }),
  })
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}))
    throw new Error(errBody.message || 'HTTP ' + res.status)
  }
}

// Resolve is isMIS || isAccounts specifically — NOT isMIS || fullDataAccess
// like every other full-access gate in this module. A full-access
// crm_persons person who is neither MIS nor Accounts-tier cannot resolve a
// flag, even though they see everyone's data elsewhere.
export function canResolveAccountsFlag({ isMIS, isAccounts }) {
  return isMIS || isAccounts
}

// MIS always can; otherwise only the original flagger, and explicitly never
// an Accounts-tier person — even on a flag they personally raised as a
// dual-role (also-a-CRM-person) user.
export function canDeleteAccountsFlag({ isMIS, isAccounts, flaggedByEmail, myEmail }) {
  if (isMIS) return true
  if (isAccounts) return false
  const isOwnFlag = !!(flaggedByEmail && myEmail && String(flaggedByEmail).trim().toLowerCase() === String(myEmail).trim().toLowerCase())
  return isOwnFlag
}

// ── Accounts tab (Phase 5) — deliberately location-agnostic, the one
// exception to every other tab's per-loader location scoping: Accounts is
// one central team, not scoped to a region the way a CRM person is. ────────
export async function fetchAccountsFlaggedCustomers(statusFilter) {
  const statusQuery = statusFilter === 'all' ? 'in.(open,resolved)' : statusFilter === 'resolved' ? 'eq.resolved' : 'eq.open'
  const customers = await fetchAllRows(
    `${SUPABASE_URL}/rest/v1/crm_customers?select=id,billing_name,location,category,assigned_crm_person_id,accounts_flag_status,accounts_flagged_at,accounts_flagged_by,accounts_resolved_at,accounts_resolved_by&accounts_flag_status=${statusQuery}&order=accounts_flagged_at.desc`
  )
  if (!customers.length) return []

  // The flagged set is always small (a handful at a time) — unlike My
  // Customers/Unassigned Pool at full-location scale, a plain IN-list here
  // never approaches the API gateway's URL-length limit, so this isn't
  // routed through fetchRowsInIdChunks.
  const ids = customers.map((c) => c.id).join(',')
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/latest_outstanding_snapshots?customer_id=in.(${ids})&select=customer_id,grand_total,bucket_0_30,bucket_31_60,bucket_61_90,bucket_above_90`,
    { headers: SB_HDRS() }
  )
  if (!res.ok) throw new Error('latest_outstanding_snapshots: HTTP ' + res.status)
  const snaps = await res.json()
  const snapMap = new Map(snaps.map((s) => [s.customer_id, s]))
  return customers.map((c) => ({ ...c, _snapshot: snapMap.get(c.id) || null }))
}

// All active crm_persons with email (no location filter — Accounts sees
// every location), for the two-tier Flagged-By/Resolved-By name resolution.
export async function fetchAccountsPersons() {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/crm_persons?is_active=eq.true&select=id,name,email`, { headers: SB_HDRS() })
  if (!res.ok) throw new Error('crm_persons: HTTP ' + res.status)
  return res.json()
}

// Employee_details is the same company-wide name/email table used
// elsewhere in the app (e.g. the login profile lookup) — a second, broader
// fallback so MIS/Accounts-tier flaggers who aren't a crm_persons row at
// all (and so never appear in fetchAccountsPersons) still resolve to a
// name instead of a raw email. Failing to fetch this isn't fatal — callers
// just fall back further, same as before this lookup existed.
export async function fetchEmployeeNamesByEmail() {
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/Employee_details?select=Employee_name,Email_Id`, { headers: SB_HDRS() })
    if (!res.ok) return {}
    const employees = await res.json()
    const map = {}
    employees.forEach((e) => {
      if (e.Email_Id) map[String(e.Email_Id).toLowerCase()] = e.Employee_name
    })
    return map
  } catch {
    return {}
  }
}

export function accountsPersonNameById(id, personsById) {
  if (!id) return '— Unassigned —'
  return personsById[id] || '(inactive person)'
}

// Two-tier fallback: crm_persons by email first, then Employee_details by
// email, then the raw email itself as a last resort.
export function accountsPersonNameByEmail(email, personsByEmail, employeesByEmail) {
  if (!email) return '—'
  const key = String(email).toLowerCase()
  return personsByEmail[key] || employeesByEmail[key] || email
}

export function locationLabel(value) {
  const loc = RU_LOCATIONS.find((l) => l.value === value)
  return loc ? loc.label : value || '—'
}
