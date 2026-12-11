"use client";
/**
 * The journal: a calm, private writing space. Entries live only in this
 * browser's IndexedDB: nothing is ever sent anywhere, and there is no way for
 * anyone else to read them. Autosaves as you write.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppWindow, Notice } from "./AppWindow";
import { useGameStore } from "@/store/gameStore";
import { db, uid, type JournalEntry } from "@/lib/database";
import { downloadBlob, dateStamp } from "@/lib/storage";
import { safeFileName } from "@/lib/image";
import { useDbList } from "@/components/interiors/useBlobTextures";
import { useConfirm } from "@/components/ui/ConfirmDialog";

const INTRO = "A little space for everything you don't always say.";
type Draft = Pick<JournalEntry, "id" | "title" | "body" | "createdAt">;

const blankDraft = (): Draft => ({ id: uid(), title: "", body: "", createdAt: Date.now() });
const monthKey = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const monthLabel = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
};
const dayLabel = (t: number) => new Date(t).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
const longDate = (t: number) => new Date(t).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const toDateInput = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const wordCount = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);

function changedFrom(d: Draft, stored: JournalEntry | undefined) {
  if (!stored) return !!(d.title.trim() || d.body.trim());
  return stored.title !== d.title || stored.body !== d.body || stored.createdAt !== d.createdAt;
}

export default function JournalApp() {
  const payload = useGameStore((s) => s.appPayload);
  const list = useDbList("journal");
  const entries = useMemo(() => (list ? [...list].sort((a, b) => b.createdAt - a.createdAt) : null), [list]);
  const [draft, setDraft] = useState<Draft | null>(() => (payload === "browse" ? null : blankDraft()));
  const [mobileView, setMobileView] = useState<"list" | "editor">(payload === "browse" ? "list" : "editor");
  const [query, setQuery] = useState("");
  const [month, setMonth] = useState<string>("all");
  const [focus, setFocus] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [confirm, dialog] = useConfirm();

  const stored = draft ? entries?.find((e) => e.id === draft.id) : undefined;
  const pending = !!draft && entries !== null && changedFrom(draft, stored);

  const persist = useCallback(async (d: Draft) => {
    try {
      await db.put("journal", { ...d, updatedAt: Date.now() });
      setError(null);
      return true;
    } catch (e) {
      setError((e as Error).message || "Your entry couldn't be saved just now.");
      return false;
    }
  }, []);

  // autosave shortly after typing stops
  useEffect(() => {
    if (!draft || !pending) return;
    const t = window.setTimeout(() => void persist(draft), 700);
    return () => window.clearTimeout(t);
  }, [draft, pending, persist]);

  // never lose the last few keystrokes when the journal is closed
  const latest = useRef({ draft, pending });
  useEffect(() => {
    latest.current = { draft, pending };
  });
  useEffect(
    () => () => {
      const { draft: d, pending: p } = latest.current;
      if (d && p) void db.put("journal", { ...d, updatedAt: Date.now() }).catch(() => {});
    },
    [],
  );

  const open = (e: JournalEntry) => {
    if (draft && pending) void persist(draft);
    setDraft({ id: e.id, title: e.title, body: e.body, createdAt: e.createdAt });
    setMobileView("editor");
  };
  const newEntry = () => {
    if (draft && pending) void persist(draft);
    setDraft(blankDraft());
    setMobileView("editor");
  };
  const remove = async () => {
    if (!draft) return;
    if (!stored) {
      setDraft(null);
      setMobileView("list");
      return;
    }
    const ok = await confirm({ title: "Delete this entry?", body: "It will be gone for good. You might like to export it first.", confirmLabel: "Delete", danger: true });
    if (ok !== true) return;
    try {
      await db.delete("journal", draft.id);
      setDraft(null);
      setMobileView("list");
    } catch (e) {
      setError((e as Error).message);
    }
  };

  // ------------------------------------------------------------ browse + search
  const months = useMemo(() => Array.from(new Set((entries ?? []).map((e) => monthKey(e.createdAt)))), [entries]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (entries ?? []).filter((e) => (month === "all" || monthKey(e.createdAt) === month) && (!q || e.title.toLowerCase().includes(q) || e.body.toLowerCase().includes(q)));
  }, [entries, query, month]);
  const grouped = useMemo(() => {
    const out: Array<{ key: string; items: JournalEntry[] }> = [];
    for (const e of filtered) {
      const k = monthKey(e.createdAt);
      if (out[out.length - 1]?.key !== k) out.push({ key: k, items: [] });
      out[out.length - 1].items.push(e);
    }
    return out;
  }, [filtered]);

  // ------------------------------------------------------------ export
  const asText = (e: Pick<JournalEntry, "title" | "body" | "createdAt">) => `${e.title || "Untitled"}\n${longDate(e.createdAt)}\n\n${e.body}\n`;
  const exportEntry = () => {
    if (!draft) return;
    downloadBlob(new Blob([asText(draft)], { type: "text/plain;charset=utf-8" }), `${safeFileName(draft.title, "journal-entry")}.txt`);
    setExportOpen(false);
  };
  const exportAllMd = () => {
    const md = ["# My Journal", "", ...(entries ?? []).flatMap((e) => [`## ${e.title || "Untitled"}`, `*${longDate(e.createdAt)}*`, "", e.body, ""])].join("\n");
    downloadBlob(new Blob([md], { type: "text/markdown;charset=utf-8" }), `journal-${dateStamp()}.md`);
    setExportOpen(false);
  };
  const exportAllJson = () => {
    downloadBlob(new Blob([JSON.stringify(entries ?? [], null, 2)], { type: "application/json" }), `journal-${dateStamp()}.json`);
    setExportOpen(false);
  };

  const status = error ? "Not saved" : pending ? "Saving…" : stored ? "Saved on this device" : "Start typing. It saves itself.";

  return (
    <AppWindow
      title="Journal"
      subtitle={INTRO}
      icon="📖"
      width="sm:max-w-5xl"
      dirty={!!error && pending}
      dirtyMessage="Your latest words couldn't be saved. If you leave now they may be lost. You could export the entry first."
      headerActions={
        <div className="relative">
          <button className="btn-soft text-sm" onClick={() => setExportOpen((v) => !v)} aria-expanded={exportOpen}>
            Export
          </button>
          {exportOpen && (
            <div className="paper pop-in absolute right-0 top-full z-10 mt-2 w-56 rounded-2xl p-2 text-sm">
              <button className="w-full rounded-xl px-3 py-2 text-left hover:bg-pink/30 disabled:opacity-40" onClick={exportEntry} disabled={!draft || (!draft.title && !draft.body)}>
                This entry (.txt)
              </button>
              <button className="w-full rounded-xl px-3 py-2 text-left hover:bg-pink/30 disabled:opacity-40" onClick={exportAllMd} disabled={!entries?.length}>
                All entries (.md)
              </button>
              <button className="w-full rounded-xl px-3 py-2 text-left hover:bg-pink/30 disabled:opacity-40" onClick={exportAllJson} disabled={!entries?.length}>
                All entries (.json backup)
              </button>
            </div>
          )}
        </div>
      }
    >
      <div className="flex min-h-0 flex-1 sm:min-h-[70dvh]">
        {/* list */}
        {!focus && (
          <aside className={`${mobileView === "list" ? "flex" : "hidden"} w-full shrink-0 flex-col border-brown/10 md:flex md:w-72 md:border-r`}>
            <div className="space-y-2 p-3">
              <button className="btn-soft btn-primary w-full text-sm" onClick={newEntry}>
                ✎ New entry
              </button>
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search your entries" className="field text-sm" aria-label="Search entries" type="search" />
              {months.length > 1 && (
                <select value={month} onChange={(e) => setMonth(e.target.value)} className="field text-sm" aria-label="Browse by month">
                  <option value="all">All dates</option>
                  {months.map((m) => (
                    <option key={m} value={m}>
                      {monthLabel(m)}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="soft-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-3">
              {entries === null ? (
                <p className="p-4 text-sm text-ink/50">Opening your journal…</p>
              ) : entries.length === 0 ? (
                <p className="p-4 font-hand text-xl leading-snug text-ink/60">Nothing here yet. Your first page is waiting whenever you are.</p>
              ) : filtered.length === 0 ? (
                <p className="p-4 text-sm text-ink/55">No entries match “{query}”.</p>
              ) : (
                grouped.map((g) => (
                  <div key={g.key} className="mb-2">
                    <div className="sticky top-0 z-[1] bg-paper/95 px-2 py-1 text-xs font-semibold uppercase tracking-wide text-ink/50">{monthLabel(g.key)}</div>
                    {g.items.map((e) => (
                      <button
                        key={e.id}
                        onClick={() => open(e)}
                        aria-current={draft?.id === e.id}
                        className="w-full rounded-2xl px-3 py-2 text-left transition-colors hover:bg-white/70 aria-[current=true]:bg-pink/30"
                      >
                        <div className="truncate font-semibold text-ink">{e.title || "Untitled"}</div>
                        <div className="text-xs text-ink/50">{dayLabel(e.createdAt)}</div>
                        {e.body && <div className="mt-0.5 line-clamp-2 text-xs text-ink/65">{e.body.slice(0, 140)}</div>}
                      </button>
                    ))}
                  </div>
                ))
              )}
            </div>
            <p className="border-t border-brown/10 p-3 text-[11px] leading-snug text-ink/55">
              🔒 Your journal lives only in this browser on this device. It is never uploaded, and no one else (not even whoever made this little world) can read it.
            </p>
          </aside>
        )}

        {/* editor */}
        <div className={`${mobileView === "editor" || focus ? "flex" : "hidden"} min-w-0 flex-1 flex-col md:flex`}>
          {draft ? (
            <>
              <div className="flex shrink-0 items-center gap-2 px-4 pt-3 sm:px-8">
                <button className="btn-soft btn-icon text-sm md:hidden" onClick={() => setMobileView("list")} aria-label="Back to entries">
                  ‹
                </button>
                <input
                  type="date"
                  value={toDateInput(draft.createdAt)}
                  onChange={(e) => {
                    if (!e.target.value) return;
                    const [y, m, d] = e.target.value.split("-").map(Number);
                    const t = new Date(draft.createdAt);
                    t.setFullYear(y, m - 1, d);
                    setDraft({ ...draft, createdAt: t.getTime() });
                  }}
                  className="field w-auto py-1 text-xs"
                  aria-label="Entry date"
                />
                <span className="ml-auto text-xs text-ink/50" aria-live="polite">
                  {status}
                </span>
                <button className="btn-soft btn-icon hidden text-sm md:inline-flex" onClick={() => setFocus((v) => !v)} title={focus ? "Show entries" : "Focus mode"} aria-pressed={focus}>
                  {focus ? "☰" : "◐"}
                </button>
                <button className="btn-soft btn-icon text-sm" onClick={remove} title="Delete entry" aria-label="Delete entry">
                  🗑
                </button>
              </div>
              {error && (
                <div className="px-4 pt-2 sm:px-8">
                  <Notice tone="error" onDismiss={() => setError(null)}>
                    {error}
                  </Notice>
                </div>
              )}
              <div className={`soft-scroll flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-4 sm:px-8 ${focus ? "mx-auto w-full max-w-3xl" : ""}`}>
                <input
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  placeholder="A title, if you like"
                  className="mt-3 w-full bg-transparent font-display text-2xl text-ink outline-none placeholder:text-ink/30 sm:text-3xl"
                  aria-label="Entry title"
                  maxLength={140}
                />
                <textarea
                  value={draft.body}
                  onChange={(e) => setDraft({ ...draft, body: e.target.value })}
                  placeholder="Dear diary…"
                  autoFocus={!stored}
                  className="mt-2 min-h-[45dvh] w-full flex-1 resize-none bg-transparent text-[1.05rem] leading-8 text-ink outline-none placeholder:text-ink/30"
                  style={{ backgroundImage: "repeating-linear-gradient(transparent, transparent 31px, rgba(195,179,220,0.35) 31px, rgba(195,179,220,0.35) 32px)", backgroundAttachment: "local" }}
                  aria-label="Entry text"
                />
                <div className="pt-2 text-right text-xs text-ink/45">{wordCount(draft.body)} words</div>
              </div>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
              <p className="max-w-sm font-hand text-2xl leading-snug text-ink/70">{INTRO}</p>
              <button className="btn-soft btn-primary" onClick={newEntry}>
                ✎ Write something
              </button>
            </div>
          )}
        </div>
      </div>
      {dialog}
    </AppWindow>
  );
}
