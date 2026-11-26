import { useState } from 'react'
import { CN } from '../../lib/contentNodes'
import { getCNCardDesc } from '../../lib/cnCardDescriptions'
import { clearCardName, setCardName } from '../../lib/activityTracking'
import { useAuth } from '../../context/AuthContext'
import { useFileViewer } from '../../context/FileViewerContext'
import { canUploadFiles, deleteContentNodeFile, invalidateContentNodes } from '../../lib/cnUploadDelete'
import { useCNSectionLoader } from '../../hooks/useCNSectionLoader'
import OverlayShell from './OverlayShell'
import CNCategoryBrowser from './CNCategoryBrowser'
import { fileCardMeta } from './fileCardMeta'
import DocCard from './DocCard'
import UploadModal from './UploadModal'
import { DOC_ICON, FOLDER_ICON, VIDEO_ICON } from './docIcons'

function openExternal(url) {
  window.open(url, '_blank', 'noopener,noreferrer')
}

// A linkFolders entry's URL can be a YouTube video just as easily as a Drive folder (Sales'
// "Akshar Yadav Sales Session" is all session recordings) — distinguished here instead of every
// caller having to say so itself, since it's fully derivable from the URL alone.
function isYoutubeUrl(url) {
  return /(?:youtu\.be\/|youtube\.com\/)/i.test(url || '')
}

// Generic content-nodes section panel — ports old-portal/js/shared.js's
// cnRenderCatGrid + cnOpenOverlay (the fully generic pair Sales calls
// directly). Renders every category under `sectionName` as a card; clicking
// one opens the same CNCategoryBrowser drill-down used by HR. Reusable by
// any module whose old-portal panel is "a plain CN grid with no special
// static cards" — confirm that shape before reusing this for a new module.
//
// trackCardOpen/trackCardClose default to false and must be set explicitly
// per module — production's own card-open/close tracking is inconsistent
// per module (Sales only tracks close, most others track nothing at all),
// so this component must not track uniformly for every consumer.
// `extraCard`, when passed, renders as the FIRST grid item, ahead of every content_nodes card —
// matches production's own `gridEl.insertBefore(card, gridEl.firstChild)` pattern for a
// module-specific tool card injected onto an otherwise-generic CN grid (Finance's "Purchase
// Request" card is the first real consumer of this; Sales' still-deferred "Deal Calculator" card
// is the same shape, for whenever that's built).
// `linkFolders`, when passed, is a { [categoryNameLowercased]: [{ name, url }] } map — a card
// whose name matches a key opens a flat list of plain external Google Drive links instead of the
// normal CNCategoryBrowser drill-down (same "hardcoded external link, no Supabase" shape as
// ResourcesPanel's owner-tier cards, just reachable from inside a generic CN grid instead of a
// dedicated panel). A link with no `url` yet (still pending from whoever owns that folder) shows
// as disabled rather than opening nothing silently.
// `hiddenCategoryNames`, when passed, is a list of category names (lowercased) to drop from the
// grid entirely for the current viewer — a per-card access gate on top of the whole-section one
// `canUploadFiles` already provides, for a specific folder that needs tighter viewing rights than
// the rest of its section (e.g. Sales' "Akshar Yadav Sales Session", owner/MIS-only). The caller
// decides who's excluded; this just does the filtering.
export default function CNSectionPanel({
  sectionName,
  title,
  breadcrumb,
  trackCardOpen = false,
  trackCardClose = false,
  extraCard = null,
  linkFolders = null,
  hiddenCategoryNames = [],
  directLinkCards = [],
}) {
  const { permissions } = useAuth()
  const canDelete = canUploadFiles(permissions)
  const { openFileViewer } = useFileViewer()

  const { loading, error, cats: allCats, reload, deleteCard } = useCNSectionLoader(sectionName)
  // directLinkCards: [{ name, desc, url }] — top-level cards that open one external link straight away (no pop-up). A real
  // content_nodes card of the same name is hidden so the grid never shows it twice.
  const directNames = directLinkCards.map((d) => d.name.trim().toLowerCase())
  const cats = allCats.filter((cat) => {
    const n = cat.name.trim().toLowerCase()
    return !hiddenCategoryNames.includes(n) && !directNames.includes(n)
  })
  const [openModule, setOpenModule] = useState(null) // { id, name } | null
  const [uploadOpen, setUploadOpen] = useState(false)
  const [deletingFileId, setDeletingFileId] = useState(null)

  async function handleDeleteDirectFile(f) {
    if (!confirm('⚠️ This file will be permanently deleted. Are you sure?')) return
    setDeletingFileId(f.id)
    try {
      await deleteContentNodeFile(f.id, f.url)
      await invalidateContentNodes()
      reload()
    } catch (e) {
      alert('❌ ' + e.message)
    } finally {
      setDeletingFileId(null)
    }
  }

  return (
    <div className="px-4 sm:px-6 py-5">
      <div className="flex items-center justify-between gap-3 mb-1">
        <div>
          <div className="text-[16px] font-semibold text-text">{title}</div>
          <div className="text-[11.5px] text-text-muted mt-0.5">{breadcrumb}</div>
        </div>
        {canDelete && (
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="text-[12px] font-medium text-primary border border-primary/30 rounded-md px-3 py-1.5 shrink-0"
          >
            📤 Upload
          </button>
        )}
      </div>

      {loading && <div className="text-center py-16 text-text-muted text-[13px]">Loading…</div>}
      {!loading && error && <div className="text-center py-16 text-danger text-[13px]">⚠️ {error}</div>}

      {!loading && !error && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-5">
          {extraCard}
          {cats.map((cat) => {
            // For a linkFolders card, the real content_nodes count is always 0 (its "sub-folders"
            // are hardcoded external Drive links, not real Supabase rows) — show the link count
            // instead so the card doesn't read as empty.
            const links = linkFolders?.[cat.name.trim().toLowerCase()]
            const count = links ? links.length : CN.totalFiles(cat.id)
            const unit = links ? 'folder' : 'file'
            return (
              <DocCard
                key={cat.id}
                icon={DOC_ICON}
                name={cat.name}
                desc={getCNCardDesc(cat.name)}
                meta={`📂 ${count} ${unit}${count === 1 ? '' : 's'}`}
                onClick={() => {
                  if (trackCardOpen) setCardName(cat.name)
                  setOpenModule({ id: cat.id, name: cat.name })
                }}
                onDelete={canDelete ? () => deleteCard(cat) : undefined}
              />
            )
          })}
          {directLinkCards.map((d) => (
            <DocCard key={d.name} icon={FOLDER_ICON} name={d.name} desc={d.desc} meta="🔗 Opens in Google Drive" onClick={() => openExternal(d.url)} />
          ))}
        </div>
      )}

      <OverlayShell
        open={!!openModule}
        onClose={() => {
          if (trackCardClose) clearCardName()
          setOpenModule(null)
        }}
        maxWidth="max-w-5xl"
        height="h-[640px]"
      >
        {openModule && (
          <>
            <div className="flex items-center gap-3 mb-5 pr-8">
              <div className="w-10 h-10 rounded-lg bg-primary-tint border border-primary/20 flex items-center justify-center text-primary shrink-0">
                {DOC_ICON}
              </div>
              <div className="text-[15px] font-semibold text-text">{openModule.name}</div>
            </div>
            {linkFolders?.[openModule.name.trim().toLowerCase()] ? (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {linkFolders[openModule.name.trim().toLowerCase()].map((link) => {
                    const isYoutube = isYoutubeUrl(link.url)
                    return (
                      <DocCard
                        key={link.name}
                        icon={isYoutube ? VIDEO_ICON : FOLDER_ICON}
                        name={link.name}
                        desc={!link.url ? 'Link coming soon.' : isYoutube ? 'Opens the YouTube video in a new tab.' : 'Opens the Google Drive folder in a new tab.'}
                        meta={!link.url ? '⏳ Pending' : isYoutube ? '▶️ Watch on YouTube' : '📁 Open Drive Folder'}
                        onClick={link.url ? () => openExternal(link.url) : undefined}
                      />
                    )
                  })}
                </div>
                {/* Files uploaded straight onto this card (Upload's "Select Card" = this one,
                    Sub-Card left as "— Upload directly to parent card —") — just the files
                    themselves, no heading and no sub-card list, kept out of the fixed Drive-link
                    grid above. Hidden entirely until there's at least one. */}
                {CN.getFiles(openModule.id).length > 0 && (
                  <div className="mt-4 pt-4 border-t border-border">
                    <div className="text-[11px] font-semibold text-text-muted uppercase tracking-wide mb-3">Other files</div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {CN.getFiles(openModule.id).map((f) => {
                        const meta = fileCardMeta(f.url)
                        return (
                          <DocCard
                            key={f.id}
                            icon={meta.icon || DOC_ICON}
                            name={f.name}
                            desc={meta.label}
                            meta="Tap to view"
                            onClick={() => openFileViewer(f.url, f.name)}
                            onDelete={canDelete && deletingFileId !== f.id ? () => handleDeleteDirectFile(f) : undefined}
                          />
                        )
                      })}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <CNCategoryBrowser rootNodeId={openModule.id} rootName={openModule.name} canDelete={canDelete} onContentChanged={reload} />
            )}
          </>
        )}
      </OverlayShell>

      <UploadModal open={uploadOpen} sectionName={sectionName} onClose={() => setUploadOpen(false)} onUploaded={reload} />
    </div>
  )
}
