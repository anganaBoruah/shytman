"use client";
/** The music player: your own songs (files, YouTube / YouTube Music, or direct links), with a visualiser. */
import { useEffect, useMemo, useRef, useState } from "react";
import { AppWindow, Notice } from "./AppWindow";
import { useGameStore } from "@/store/gameStore";
import { db, uid, type Track } from "@/lib/database";
import { useObjectUrl } from "@/lib/useObjectUrl";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { readAudioTags } from "@/lib/id3";
import { formatBytes } from "@/lib/storage";
import {
  useMusic,
  useMusicPrefs,
  initMusic,
  play,
  toggle,
  next,
  prev,
  seek,
  getAnalyser,
  clearMusicError,
  probeLink,
  canPlayFile,
  MAX_SONG_BYTES,
  type RepeatMode,
} from "@/lib/musicPlayer";
import { mulberry32 } from "@/lib/math";
import { parseYouTubeLink, youTubeThumbnail } from "@/lib/youtube";

const time = (s: number) => {
  if (!Number.isFinite(s) || s < 0) return "0:00";
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
};

function hashOf(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Album art, or a soft generated cover when a song has none. */
function Cover({ track, className = "" }: { track: Track | null; className?: string }) {
  const url = useObjectUrl(track?.artwork) ?? youTubeThumbnail(track?.youtube);
  const style = useMemo(() => {
    const r = mulberry32(hashOf(track?.title ?? "a little world"));
    const pal = ["#f4b6c2", "#c3b3dc", "#a9d3ea", "#9dbb86", "#f6d77d", "#f3b38a"];
    const a = pal[Math.floor(r() * pal.length)];
    const b = pal[Math.floor(r() * pal.length)];
    return { background: `radial-gradient(circle at ${20 + r() * 60}% ${20 + r() * 60}%, #fffdf8 0%, ${a} 45%, ${b} 100%)` };
  }, [track?.title]);
  if (url) return <img src={url} alt="" className={`object-cover ${className}`} />;
  return (
    <div className={`flex items-center justify-center ${className}`} style={style}>
      <span className="font-display text-4xl text-white/90 drop-shadow">{track ? (track.title.trim()[0] ?? "♪").toUpperCase() : "♪"}</span>
    </div>
  );
}

function Visualiser({ playing }: { playing: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const playingRef = useRef(playing);
  useEffect(() => {
    playingRef.current = playing;
  }, [playing]);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d")!;
    const data = new Uint8Array(128);
    const levels = new Float32Array(32);
    let raf = 0;
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = c.clientWidth * dpr;
      const h = c.clientHeight * dpr;
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
      ctx.clearRect(0, 0, w, h);
      const an = getAnalyser();
      if (an) an.getByteFrequencyData(data);
      const bars = levels.length;
      for (let i = 0; i < bars; i++) {
        let target: number;
        if (an && playingRef.current) {
          // emphasise the musical range, skipping the very top bins
          const bin = Math.floor(Math.pow(i / bars, 1.4) * 90) + 1;
          target = data[bin] / 255;
        } else if (playingRef.current) {
          // nothing to listen in on (links, YouTube, or no captureStream): a gentle stand-in that still breathes with the music
          target = 0.25 + 0.2 * Math.sin(t * 0.004 + i * 0.5) * Math.sin(t * 0.0013 + i * 0.21) + 0.1 * Math.sin(t * 0.009 + i);
        } else target = 0.04;
        levels[i] += (target - levels[i]) * 0.25;
        const bw = w / bars;
        const bh = Math.max(3 * dpr, levels[i] * h * 0.95);
        const hue = 340 - (i / bars) * 120;
        ctx.fillStyle = `hsla(${hue}, 65%, 78%, 0.95)`;
        const x = i * bw + bw * 0.18;
        const r = Math.min(bw * 0.32, bh / 2);
        ctx.beginPath();
        ctx.roundRect(x, h - bh, bw * 0.64, bh, r);
        ctx.fill();
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} className="h-20 w-full" aria-hidden />;
}

function TrackRow({ t, index, count, isCurrent, playing, onPlay, onMove, onDelete }: { t: Track; index: number; count: number; isCurrent: boolean; playing: boolean; onPlay: () => void; onMove: (d: -1 | 1) => void; onDelete: () => void }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(t.title);
  const [artist, setArtist] = useState(t.artist);
  const save = () => {
    setEditing(false);
    if (title.trim() !== t.title || artist.trim() !== t.artist) void db.put("tracks", { ...t, title: title.trim() || t.title, artist: artist.trim() });
  };
  return (
    <li className={`group flex items-center gap-3 rounded-2xl px-2 py-1.5 ${isCurrent ? "bg-pink/30" : "hover:bg-white/60"}`}>
      <button onClick={onPlay} className="relative h-11 w-11 shrink-0 overflow-hidden rounded-xl" aria-label={`Play ${t.title}`}>
        <Cover track={t} className="h-full w-full" />
        <span className={`absolute inset-0 flex items-center justify-center bg-ink/30 text-white transition-opacity ${isCurrent ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}>{isCurrent && playing ? "❚❚" : "▶"}</span>
      </button>
      {editing ? (
        <form
          className="flex min-w-0 flex-1 flex-col gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} className="field py-1 text-sm" aria-label="Song title" maxLength={120} />
          <input value={artist} onChange={(e) => setArtist(e.target.value)} onBlur={save} placeholder="Artist" className="field py-1 text-xs" aria-label="Artist" maxLength={120} />
        </form>
      ) : (
        <button onClick={onPlay} className="min-w-0 flex-1 text-left">
          <div className="truncate text-sm font-semibold text-ink">{t.title}</div>
          <div className="truncate text-xs text-ink/55">
            {t.artist || (t.youtube ? "YouTube" : "Unknown artist")}
            {t.url ? " · link" : t.youtube ? (t.youtube.playlistId ? " · YouTube playlist" : t.artist ? " · YouTube" : "") : ""}
          </div>
        </button>
      )}
      <div className="flex shrink-0 items-center opacity-70 group-hover:opacity-100">
        <button className="btn-icon h-8 min-w-8 rounded-full text-xs hover:bg-white" onClick={() => onMove(-1)} disabled={index === 0} aria-label="Move up" title="Move up">
          ▲
        </button>
        <button className="btn-icon h-8 min-w-8 rounded-full text-xs hover:bg-white" onClick={() => onMove(1)} disabled={index === count - 1} aria-label="Move down" title="Move down">
          ▼
        </button>
        <button className="btn-icon h-8 min-w-8 rounded-full text-xs hover:bg-white" onClick={() => setEditing((v) => !v)} aria-label="Edit details" title="Edit title and artist">
          ✎
        </button>
        <button className="btn-icon h-8 min-w-8 rounded-full text-xs hover:bg-white" onClick={onDelete} aria-label="Remove song" title="Remove">
          ✕
        </button>
      </div>
    </li>
  );
}

export default function MusicPlayer() {
  const showToast = useGameStore((s) => s.showToast);
  const { tracks, currentId, playing, loading, position, duration, error, nowPlaying } = useMusic();
  const prefs = useMusicPrefs();
  const [notes, setNotes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [link, setLink] = useState({ url: "", title: "", artist: "" });
  const [scrub, setScrub] = useState<number | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [confirm, dialog] = useConfirm();

  useEffect(() => initMusic(), []);
  const current = tracks?.find((t) => t.id === currentId) ?? null;
  const nextOrder = () => (tracks?.reduce((m, t) => Math.max(m, t.order), 0) ?? 0) + 1;

  const addFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (!list.length) return;
    setBusy(true);
    setNotes([]);
    const errs: string[] = [];
    let order = nextOrder();
    let added = 0;
    for (const f of list) {
      if (f.size > MAX_SONG_BYTES) {
        errs.push(`"${f.name}" is larger than ${formatBytes(MAX_SONG_BYTES)}.`);
        continue;
      }
      if (!canPlayFile(f)) {
        errs.push(`"${f.name}" isn't a format this browser can play. MP3 or M4A work almost everywhere.`);
        continue;
      }
      try {
        const tags = await readAudioTags(f);
        const fallbackTitle = f.name.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").trim();
        await db.put("tracks", {
          id: uid(),
          title: tags.title || fallbackTitle || "Untitled song",
          artist: tags.artist ?? "",
          blob: f,
          artwork: tags.picture,
          mimeType: f.type,
          order: order++,
          createdAt: Date.now(),
        });
        added++;
      } catch (e) {
        errs.push((e as Error).message || `"${f.name}" couldn't be added.`);
        if ((e as { kind?: string }).kind === "quota") break;
      }
    }
    setBusy(false);
    setNotes(errs);
    if (added) showToast(added === 1 ? "Added to your playlist ♪" : `${added} songs added ♪`);
  };

  const addLink = async () => {
    const url = link.url.trim();
    if (!url) return;
    setNotes([]);
    // YouTube / YouTube Music: played in YouTube's own player
    const yt = parseYouTubeLink(url);
    if (yt && "error" in yt) {
      setNotes([yt.error]);
      return;
    }
    if (yt) {
      const title = link.title.trim();
      try {
        await db.put("tracks", {
          id: uid(),
          title: title || (yt.playlistId ? "YouTube playlist" : "A song from YouTube"),
          artist: link.artist.trim(),
          youtube: { ...yt, autoTitle: !title && !!yt.videoId },
          order: nextOrder(),
          createdAt: Date.now(),
        });
        setLink({ url: "", title: "", artist: "" });
        setLinkOpen(false);
        showToast(yt.playlistId ? "Playlist added ♪" : "Added to your playlist ♪");
      } catch (e) {
        setNotes([(e as Error).message]);
      }
      return;
    }
    setBusy(true);
    const r = await probeLink(url);
    setBusy(false);
    if (!r.ok) {
      setNotes([r.reason]);
      return;
    }
    const guess = decodeURIComponent(new URL(url).pathname.split("/").pop() ?? "").replace(/\.[^.]+$/, "");
    try {
      await db.put("tracks", { id: uid(), title: link.title.trim() || guess || "A song from the web", artist: link.artist.trim(), url, order: nextOrder(), createdAt: Date.now() });
      setLink({ url: "", title: "", artist: "" });
      setLinkOpen(false);
      showToast("Added to your playlist ♪");
    } catch (e) {
      setNotes([(e as Error).message]);
    }
  };

  const move = (t: Track, d: -1 | 1) => {
    if (!tracks) return;
    const i = tracks.findIndex((x) => x.id === t.id);
    const o = tracks[i + d];
    if (!o) return;
    void db.putMany("tracks", [
      { ...t, order: o.order },
      { ...o, order: t.order === o.order ? t.order + d : t.order },
    ]);
  };

  const remove = async (t: Track) => {
    const ok = await confirm({ title: `Remove “${t.title}”?`, body: t.blob ? "The song file will be deleted from this device." : undefined, confirmLabel: "Remove", danger: true });
    if (ok === true) await db.delete("tracks", t.id);
  };

  const repeatNext: Record<RepeatMode, RepeatMode> = { all: "one", one: "off", off: "all" };
  const shownPos = scrub ?? position;

  return (
    <AppWindow
      title="Music"
      subtitle="play it loud, or keep it soft"
      icon="🎶"
      width="sm:max-w-4xl"
      headerActions={
        <button className="btn-soft btn-primary text-sm" onClick={() => fileInput.current?.click()} disabled={busy}>
          ＋ <span className="max-sm:hidden">Add songs</span>
        </button>
      }
    >
      <input ref={fileInput} type="file" accept="audio/*,.mp3,.m4a,.aac,.ogg,.opus,.wav,.flac" multiple hidden onChange={(e) => e.target.files && addFiles(e.target.files).finally(() => (e.target.value = ""))} />
      <div className="soft-scroll grid min-h-0 flex-1 gap-5 overflow-y-auto p-4 sm:p-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        {/* now playing */}
        <div className="flex flex-col items-center gap-4">
          <div className={`relative aspect-square w-full max-w-[17rem] overflow-hidden rounded-[2rem] shadow-[0_18px_40px_-18px_rgba(74,58,50,0.6)] transition-transform duration-700 ${playing ? "scale-100" : "scale-[0.97]"}`}>
            {/* a YouTube song shows YouTube's own player here (YouTubeDock lays it over this spot) */}
            {current?.youtube ? <div data-yt-anchor className="h-full w-full bg-ink/10" /> : <Cover track={current} className="h-full w-full" />}
          </div>
          <div className="w-full text-center">
            <div className="truncate font-display text-2xl text-ink">{nowPlaying?.title ?? current?.title ?? "Nothing playing"}</div>
            <div className="truncate text-sm text-ink/60">
              {current ? nowPlaying?.artist || current.artist || (current.youtube ? "YouTube" : "Unknown artist") : tracks?.length ? "Pick a song to begin" : "Add a few songs you love"}
            </div>
          </div>
          <Visualiser playing={playing} />
          <div className="w-full">
            <input
              type="range"
              className="slider"
              min={0}
              max={duration || 1}
              step={0.1}
              value={Math.min(shownPos, duration || 1)}
              onChange={(e) => setScrub(Number(e.target.value))}
              onPointerUp={() => {
                if (scrub !== null) seek(scrub);
                setScrub(null);
              }}
              onKeyUp={() => {
                if (scrub !== null) seek(scrub);
                setScrub(null);
              }}
              disabled={!current || !duration}
              aria-label="Seek"
            />
            <div className="flex justify-between text-xs text-ink/55">
              <span>{time(shownPos)}</span>
              <span>{loading ? "loading…" : time(duration)}</span>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button className="btn-soft btn-icon text-sm" aria-pressed={prefs.shuffle} onClick={() => prefs.set({ shuffle: !prefs.shuffle })} title="Shuffle" aria-label="Shuffle">
              <span className={prefs.shuffle ? "text-pink-deep" : "text-ink/40"}>⤨</span>
            </button>
            <button className="btn-soft btn-icon text-lg" onClick={prev} disabled={!tracks?.length} aria-label="Previous">
              ⏮
            </button>
            <button className="btn-soft btn-primary flex h-14 w-14 items-center justify-center rounded-full text-xl" onClick={() => toggle()} disabled={!tracks?.length} aria-label={playing ? "Pause" : "Play"}>
              {playing ? "❚❚" : "▶"}
            </button>
            <button className="btn-soft btn-icon text-lg" onClick={next} disabled={!tracks?.length} aria-label="Next">
              ⏭
            </button>
            <button className="btn-soft btn-icon text-sm" onClick={() => prefs.set({ repeat: repeatNext[prefs.repeat] })} title={`Repeat: ${prefs.repeat}`} aria-label={`Repeat: ${prefs.repeat}`}>
              <span className={prefs.repeat === "off" ? "text-ink/40" : "text-pink-deep"}>{prefs.repeat === "one" ? "🔂" : "🔁"}</span>
            </button>
          </div>
          <label className="flex w-full max-w-xs items-center gap-3 text-sm text-ink/70">
            <span aria-hidden>🔈</span>
            <input type="range" className="slider" min={0} max={1} step={0.01} value={prefs.volume} onChange={(e) => prefs.set({ volume: Number(e.target.value) })} aria-label="Volume" />
            <span aria-hidden>🔊</span>
          </label>
        </div>

        {/* playlist */}
        <div className="flex min-w-0 flex-col gap-3">
          {error && (
            <Notice tone="error" onDismiss={clearMusicError}>
              {error}
            </Notice>
          )}
          {notes.length > 0 && (
            <Notice tone="error" onDismiss={() => setNotes([])}>
              <ul className="space-y-1">
                {notes.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
            </Notice>
          )}
          {busy && <Notice>Adding…</Notice>}
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg text-ink">Your playlist</h2>
            <button className="chip" onClick={() => setLinkOpen((v) => !v)} aria-expanded={linkOpen}>
              ♪ Add from YouTube Music
            </button>
          </div>
          {linkOpen && (
            <form
              className="paper space-y-2 rounded-2xl p-3"
              onSubmit={(e) => {
                e.preventDefault();
                void addLink();
              }}
            >
              <input value={link.url} onChange={(e) => setLink({ ...link, url: e.target.value })} placeholder="Paste a YouTube Music link, or a link to an audio file" className="field text-sm" inputMode="url" aria-label="Song link" required />
              <div className="flex gap-2">
                <input value={link.title} onChange={(e) => setLink({ ...link, title: e.target.value })} placeholder="Title" className="field text-sm" aria-label="Title" />
                <input value={link.artist} onChange={(e) => setLink({ ...link, artist: e.target.value })} placeholder="Artist" className="field text-sm" aria-label="Artist" />
              </div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] leading-snug text-ink/55">
                  In YouTube Music, tap ⋮ → Share → Copy link on a song, album or playlist. Title and artist fill in by themselves. (Spotify and Apple Music links can&apos;t be played.)
                </p>
                <button className="btn-soft btn-sage shrink-0 text-sm" disabled={busy}>
                  Add
                </button>
              </div>
            </form>
          )}
          {tracks === null ? (
            <p className="py-8 text-center text-sm text-ink/50">Opening your playlist…</p>
          ) : tracks.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-brown/20 p-8 text-center">
              <div className="text-4xl">🎸</div>
              <p className="font-hand text-2xl leading-snug text-ink/70">Your playlist is empty for now. Add songs from your device, and they&apos;ll play here and around the village.</p>
              <button className="btn-soft btn-primary text-sm" onClick={() => fileInput.current?.click()}>
                ＋ Add songs
              </button>
            </div>
          ) : (
            <ul className="space-y-1">
              {tracks.map((t, i) => (
                <TrackRow key={t.id} t={t} index={i} count={tracks.length} isCurrent={t.id === currentId} playing={playing} onPlay={() => (t.id === currentId ? toggle() : play(t.id))} onMove={(d) => move(t, d)} onDelete={() => remove(t)} />
              ))}
            </ul>
          )}
          <p className="mt-auto pt-2 text-[11px] text-ink/45">Songs you add stay on this device. Music keeps playing while you explore. Close this window any time.</p>
        </div>
      </div>
      {dialog}
    </AppWindow>
  );
}
