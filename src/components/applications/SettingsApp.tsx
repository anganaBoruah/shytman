"use client";
/** Settings: sound, world, controls, and an honest look at where your data lives. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AppWindow, Notice } from "./AppWindow";
import { useSettings, type Quality } from "@/store/settingsStore";
import { useGameStore } from "@/store/gameStore";
import { storageEstimate, requestPersistence, formatBytes, exportBackup, importBackup, downloadBlob, dateStamp } from "@/lib/storage";
import { db, type StoreName } from "@/lib/database";
import { useConfirm } from "@/components/ui/ConfirmDialog";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="font-display text-lg text-ink">{title}</h2>
      <div className="space-y-3 rounded-3xl bg-white/50 p-4">{children}</div>
    </section>
  );
}

function Slider({ label, value, onChange, disabled }: { label: string; value: number; onChange: (v: number) => void; disabled?: boolean }) {
  return (
    <label className={`grid grid-cols-[7.5rem_1fr_2.5rem] items-center gap-3 text-sm ${disabled ? "opacity-50" : ""}`}>
      <span className="text-ink/80">{label}</span>
      <input type="range" className="slider" min={0} max={1} step={0.01} value={value} onChange={(e) => onChange(Number(e.target.value))} disabled={disabled} />
      <span className="text-right text-xs tabular-nums text-ink/55">{Math.round(value * 100)}</span>
    </label>
  );
}

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Array<[T, string]>; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="w-[7.5rem] shrink-0 text-ink/80">{label}</span>
      {options.map(([v, l]) => (
        <button key={v} className="chip" aria-pressed={value === v} onClick={() => onChange(v)}>
          {l}
        </button>
      ))}
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 text-sm">
      <span className="text-ink/80">{label}</span>
      <button role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className={`relative h-6 w-11 rounded-full transition-colors ${checked ? "bg-pink-deep" : "bg-ink/20"}`}>
        <span className={`absolute left-0 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${checked ? "translate-x-[1.35rem]" : "translate-x-0.5"}`} />
      </button>
    </label>
  );
}

const PARTS: Array<{ id: string; label: string; stores: StoreName[] }> = [
  { id: "paintings", label: "Paintings", stores: ["paintings"] },
  { id: "journal", label: "Journal", stores: ["journal"] },
  { id: "photos", label: "Photos & albums", stores: ["photos", "albums"] },
  { id: "tracks", label: "Songs", stores: ["tracks"] },
];

async function loadStorageInfo() {
  const usage = await storageEstimate();
  const persisted = (await navigator.storage?.persisted?.()) ?? null;
  const counts: Record<string, number> = {};
  for (const p of PARTS) counts[p.id] = (await db.getAll(p.stores[0]).catch(() => [])).length;
  return { usage, persisted, counts };
}

export default function SettingsApp() {
  const s = useSettings();
  const showToast = useGameStore((st) => st.showToast);
  const [usage, setUsage] = useState<{ usage: number; quota: number } | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [include, setInclude] = useState<Record<string, boolean>>({ paintings: true, journal: true, photos: true, tracks: false });
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const importInput = useRef<HTMLInputElement>(null);
  const [confirm, dialog] = useConfirm();

  const refresh = () =>
    loadStorageInfo().then((info) => {
      setUsage(info.usage);
      setPersisted(info.persisted);
      setCounts(info.counts);
    });
  useEffect(() => {
    let alive = true;
    loadStorageInfo().then((info) => {
      if (!alive) return;
      setUsage(info.usage);
      setPersisted(info.persisted);
      setCounts(info.counts);
    });
    return () => {
      alive = false;
    };
  }, []);

  const doExport = async () => {
    const stores = PARTS.filter((p) => include[p.id]).flatMap((p) => p.stores);
    if (!stores.length) return;
    setBusy("export");
    setMessage(null);
    try {
      const blob = await exportBackup([...stores, "kv"]);
      downloadBlob(blob, `a-little-world-backup-${dateStamp()}.json`);
      setMessage({ tone: "ok", text: `Backup ready (${formatBytes(blob.size)}). Keep it somewhere safe, like your files or a USB stick.` });
    } catch {
      setMessage({ tone: "error", text: "The backup couldn't be created. If you have lots of songs, try leaving them out." });
    } finally {
      setBusy(null);
    }
  };

  const doImport = async (file: File) => {
    const ok = await confirm({
      title: "Restore from this backup?",
      body: "Everything in the backup will be added back. Items that already exist with the same identity are replaced by the backup's copy; everything else stays.",
      confirmLabel: "Restore",
    });
    if (ok !== true) return;
    setBusy("import");
    setMessage(null);
    try {
      const { counts: c } = await importBackup(file);
      const parts = Object.entries(c)
        .filter(([k, n]) => n > 0 && k !== "kv")
        .map(([k, n]) => `${n} ${k}`);
      setMessage({ tone: "ok", text: parts.length ? `Restored ${parts.join(", ")}. ✿` : "That backup was empty." });
      showToast("Your things are back home ✿");
      void refresh();
    } catch (e) {
      setMessage({ tone: "error", text: (e as Error).message || "That backup couldn't be restored." });
    } finally {
      setBusy(null);
    }
  };

  const pct = usage && usage.quota ? Math.min(100, (usage.usage / usage.quota) * 100) : 0;

  return (
    <AppWindow title="Settings" subtitle="make yourself at home" icon="⚙️" width="sm:max-w-2xl">
      <input ref={importInput} type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && doImport(e.target.files[0]).finally(() => (e.target.value = ""))} />
      <div className="soft-scroll min-h-0 flex-1 space-y-6 overflow-y-auto p-4 sm:p-6">
        <Section title="Sound">
          <Toggle label="Mute everything" checked={s.muted} onChange={(v) => s.set({ muted: v })} />
          <Slider label="Overall" value={s.masterVolume} onChange={(v) => s.set({ masterVolume: v })} disabled={s.muted} />
          <Slider label="Music" value={s.musicVolume} onChange={(v) => s.set({ musicVolume: v })} disabled={s.muted} />
          <Slider label="Nature sounds" value={s.ambientVolume} onChange={(v) => s.set({ ambientVolume: v })} disabled={s.muted} />
          <Slider label="Little sounds" value={s.sfxVolume} onChange={(v) => s.set({ sfxVolume: v })} disabled={s.muted} />
        </Section>

        <Section title="The world">
          <Choice
            label="Time of day"
            value={s.timeMode}
            options={[
              ["cycle", "Let it pass"],
              ["day", "Day"],
              ["sunset", "Sunset"],
              ["night", "Night"],
            ]}
            onChange={(v) => s.set({ timeMode: v })}
          />
          <Choice
            label="Weather"
            value={s.weather}
            options={[
              ["auto", "Changes now and then"],
              ["clear", "Always clear"],
              ["rain", "Gentle rain"],
            ]}
            onChange={(v) => s.set({ weather: v })}
          />
          <Choice<Quality>
            label="Graphics"
            value={s.quality}
            options={[
              ["auto", "Automatic"],
              ["low", "Light (faster)"],
              ["high", "Detailed"],
            ]}
            onChange={(v) => s.set({ quality: v })}
          />
        </Section>

        <Section title="Controls">
          <label className="grid grid-cols-[7.5rem_1fr_2.5rem] items-center gap-3 text-sm">
            <span className="text-ink/80">Camera speed</span>
            <input type="range" className="slider" min={0.4} max={2} step={0.05} value={s.cameraSensitivity} onChange={(e) => s.set({ cameraSensitivity: Number(e.target.value) })} />
            <span className="text-right text-xs tabular-nums text-ink/55">{s.cameraSensitivity.toFixed(1)}×</span>
          </label>
          <Toggle label="Invert camera up/down" checked={s.invertY} onChange={(v) => s.set({ invertY: v })} />
          <Toggle label="Show controls hint" checked={s.showControlsHint} onChange={(v) => s.set({ showControlsHint: v })} />
        </Section>

        <Section title="Your things">
          <p className="text-sm leading-relaxed text-ink/80">
            Everything you make here (paintings, journal entries, photos and songs) is saved <strong>only in this browser, on this device</strong>. Nothing is uploaded, there are no accounts, no
            analytics and no tracking. Nobody else can see your things, including whoever made this world for you.
          </p>
          <p className="text-sm leading-relaxed text-ink/70">
            Browsers can occasionally clear stored data, for example when a phone is very low on space or if site data is cleared. Keeping a backup now and then is a good idea.
          </p>
          {usage && (
            <div>
              <div className="mb-1 flex justify-between text-xs text-ink/60">
                <span>Space used: {formatBytes(usage.usage)}</span>
                {usage.quota > 0 && <span>available: about {formatBytes(usage.quota)}</span>}
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-ink/10">
                <div className="h-full rounded-full bg-pink-deep" style={{ width: `${Math.max(1.5, pct)}%` }} />
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {persisted ? (
              <span className="text-ink/70">✓ This browser has agreed to keep your things safe.</span>
            ) : (
              <button
                className="btn-soft text-sm"
                onClick={async () => {
                  const ok = await requestPersistence();
                  setPersisted(ok);
                  setMessage(ok ? { tone: "ok", text: "This browser will now keep your things unless you clear them yourself." } : { tone: "error", text: "This browser decided not to promise that. Backups are the safest bet." });
                }}
              >
                Ask the browser to keep my things
              </button>
            )}
          </div>

          <div className="space-y-2 border-t border-brown/10 pt-3">
            <div className="text-sm font-semibold text-ink/80">Backup</div>
            <div className="flex flex-wrap gap-2">
              {PARTS.map((p) => (
                <button key={p.id} className="chip" aria-pressed={include[p.id]} onClick={() => setInclude({ ...include, [p.id]: !include[p.id] })}>
                  {p.label}
                  {counts[p.id] !== undefined ? ` · ${counts[p.id]}` : ""}
                </button>
              ))}
            </div>
            <p className="text-xs text-ink/55">Songs can make a backup very large, so they&apos;re left out unless you choose them.</p>
            <div className="flex flex-wrap gap-2">
              <button className="btn-soft btn-sage text-sm" onClick={doExport} disabled={!!busy || !Object.values(include).some(Boolean)}>
                {busy === "export" ? "Preparing…" : "⬇ Save a backup"}
              </button>
              <button className="btn-soft text-sm" onClick={() => importInput.current?.click()} disabled={!!busy}>
                {busy === "import" ? "Restoring…" : "Restore from backup"}
              </button>
            </div>
          </div>
          {message && (
            <Notice tone={message.tone} onDismiss={() => setMessage(null)}>
              {message.text}
            </Notice>
          )}
        </Section>

        <p className="pb-2 text-center font-hand text-lg text-ink/55">Every tree, frog and note in this world was made by hand, in code. ✿</p>
      </div>
      {dialog}
    </AppWindow>
  );
}
