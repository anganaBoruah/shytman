/**
 * The player's own music. A single engine for the whole page so songs keep
 * playing after the player window is closed and while walking around.
 *
 * Uploaded songs play through Web Audio (so the visualiser can see them).
 * Linked songs play through a plain <audio> element: most hosts don't allow
 * cross-origin analysis, and routing them through Web Audio would mute them.
 * YouTube / YouTube Music songs play in YouTube's own embedded player (see
 * youtube.ts and YouTubeDock).
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { db, onDbChange, type Track } from "./database";
import { getAudioContext, getMusicDestination, duckBackgroundMusic, setAudioKeepAlive } from "./audio";
import { loadYouTubeApi, youTubeErrorMessage, YT_STATE, type YTPlayer } from "./youtube";
import { useSettings } from "@/store/settingsStore";

export type RepeatMode = "all" | "one" | "off";

interface MusicPrefs {
  volume: number;
  repeat: RepeatMode;
  shuffle: boolean;
  lastTrackId: string | null;
  set: (p: Partial<Omit<MusicPrefs, "set">>) => void;
}

/** Music preferences persist across visits. */
export const useMusicPrefs = create<MusicPrefs>()(
  persist(
    (set) => ({
      volume: 0.8,
      repeat: "all",
      shuffle: false,
      lastTrackId: null,
      set: (p) => set(p),
    }),
    { name: "alwfy-music" },
  ),
);

interface MusicState {
  tracks: Track[] | null;
  currentId: string | null;
  playing: boolean;
  loading: boolean;
  position: number;
  duration: number;
  error: string | null;
  /** What YouTube says is playing (the song within a playlist, say), when that's known. */
  nowPlaying: { title: string; artist: string } | null;
}

export const useMusic = create<MusicState>(() => ({
  tracks: null,
  currentId: null,
  playing: false,
  loading: false,
  position: 0,
  duration: 0,
  error: null,
  nowPlaying: null,
}));

// ------------------------------------------------------------------ engine
let localEl: HTMLAudioElement | null = null;
let remoteEl: HTMLAudioElement | null = null;
let gain: GainNode | null = null;
let analyser: AnalyserNode | null = null;
let currentUrl: string | null = null;
let artworkUrl: string | null = null;
let active: HTMLAudioElement | null = null;
let initialised = false;

const sorted = (t: Track[]) => [...t].sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);

function makeEl() {
  const el = new Audio();
  el.preload = "auto";
  el.addEventListener("timeupdate", () => el === active && useMusic.setState({ position: el.currentTime }));
  el.addEventListener("durationchange", () => el === active && useMusic.setState({ duration: Number.isFinite(el.duration) ? el.duration : 0 }));
  el.addEventListener("playing", () => el === active && useMusic.setState({ playing: true, loading: false, error: null }));
  el.addEventListener("waiting", () => el === active && useMusic.setState({ loading: true }));
  el.addEventListener("pause", () => el === active && useMusic.setState({ playing: false }));
  el.addEventListener("ended", () => el === active && onEnded());
  el.addEventListener("error", () => {
    if (el !== active || !el.src) return;
    const t = currentTrack();
    useMusic.setState({
      playing: false,
      loading: false,
      error: t?.url
        ? "This link couldn't be played. Only direct links to audio files work (for example ending in .mp3, .m4a or .ogg). Links to streaming apps can't be played here."
        : "This song couldn't be played. Its format may not be supported by this browser. MP3 and M4A work almost everywhere.",
    });
  });
  return el;
}

function ensureLocalRouting() {
  if (!localEl) localEl = makeEl();
  const ctx = getAudioContext();
  const dest = getMusicDestination();
  if (ctx && dest && !gain) {
    try {
      const src = ctx.createMediaElementSource(localEl);
      gain = ctx.createGain();
      analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.82;
      // the music bus is tuned for the soft background score; bring songs back up to full
      src.connect(gain).connect(analyser).connect(dest);
      gain.gain.value = 2 * useMusicPrefs.getState().volume;
    } catch {
      // already connected or unsupported: play un-routed
    }
  }
  return localEl;
}

// ------------------------------------------------------------------ YouTube
let yt: YTPlayer | null = null;
let ytPromise: Promise<YTPlayer> | null = null;
let ytHost: HTMLElement | null = null;
/** The current song is a YouTube one (so the controls drive the YouTube player). */
let ytActive = false;
let ytPoll = 0;

/** YouTubeDock hands over the (always visible) element the player lives in. */
export function registerYouTubeHost(el: HTMLElement | null) {
  ytHost = el;
}

function ensureYouTube(): Promise<YTPlayer> {
  if (ytPromise) return ytPromise;
  ytPromise = loadYouTubeApi().then(
    (YT) =>
      new Promise<YTPlayer>((resolve, reject) => {
        if (!ytHost) return reject(new Error("The YouTube player isn't ready yet. Try again in a moment."));
        const mount = document.createElement("div");
        ytHost.appendChild(mount);
        const p = new YT.Player(mount, {
          host: "https://www.youtube-nocookie.com",
          width: "100%",
          height: "100%",
          playerVars: { playsinline: 1, rel: 0, modestbranding: 1, origin: window.location.origin },
          events: {
            onReady: () => {
              yt = p;
              resolve(p);
            },
            onStateChange: (e) => onYouTubeState(e.data),
            onError: (e) => {
              if (!ytActive) return;
              useMusic.setState({ playing: false, loading: false, error: youTubeErrorMessage(e.data) });
            },
          },
        });
      }),
  );
  ytPromise.catch(() => (ytPromise = null));
  return ytPromise;
}

function onYouTubeState(s: number) {
  if (!ytActive || !yt) return;
  if (s === YT_STATE.PLAYING) {
    useMusic.setState({ playing: true, loading: false, error: null });
    noteYouTubeSong();
    window.clearInterval(ytPoll);
    ytPoll = window.setInterval(() => {
      if (!ytActive || !yt) return window.clearInterval(ytPoll);
      useMusic.setState({ position: yt.getCurrentTime() || 0, duration: yt.getDuration() || 0 });
    }, 500);
  } else if (s === YT_STATE.PAUSED) {
    useMusic.setState({ playing: false });
  } else if (s === YT_STATE.BUFFERING) {
    useMusic.setState({ loading: true });
  } else if (s === YT_STATE.ENDED) {
    // a playlist moves on by itself; this is the end of the song, or of the whole playlist
    useMusic.setState({ playing: false });
    onEnded();
  }
}

/** Show what YouTube is playing, and fill in a song's title the first time it plays. */
function noteYouTubeSong() {
  const t = currentTrack();
  const data = yt?.getVideoData();
  if (!t?.youtube || !data?.title) return;
  const artist = (data.author ?? "").replace(/ - Topic$/, "");
  useMusic.setState({ nowPlaying: { title: data.title, artist } });
  if (t.youtube.autoTitle && t.youtube.videoId) {
    void db.put("tracks", { ...t, title: data.title, artist: t.artist || artist, youtube: { videoId: t.youtube.videoId } });
  }
  if ("mediaSession" in navigator) {
    try {
      navigator.mediaSession.metadata = new MediaMetadata({ title: data.title, artist, album: "A Little World" });
    } catch {}
  }
}

function stopYouTube() {
  if (!ytActive) return;
  ytActive = false;
  window.clearInterval(ytPoll);
  yt?.stopVideo();
  useMusic.setState({ nowPlaying: null });
}

/** The current YouTube playlist position, if the song is a playlist. */
function ytPlaylistAt() {
  const list = yt?.getPlaylist();
  return list?.length ? { index: yt!.getPlaylistIndex(), count: list.length } : null;
}

function applyVolume() {
  const v = useMusicPrefs.getState().volume;
  if (gain) gain.gain.value = 2 * v;
  else if (localEl) localEl.volume = v;
  const s = useSettings.getState();
  const outside = s.muted ? 0 : Math.min(1, v * s.musicVolume * s.masterVolume);
  if (remoteEl) remoteEl.volume = outside;
  if (yt) {
    if (outside === 0) yt.mute();
    else {
      yt.unMute();
      yt.setVolume(Math.round(outside * 100));
    }
  }
}

export function getAnalyser(): AnalyserNode | null {
  return active === localEl ? analyser : null;
}

function currentTrack() {
  const { tracks, currentId } = useMusic.getState();
  return tracks?.find((t) => t.id === currentId) ?? null;
}

function setMediaSession(t: Track) {
  if (!("mediaSession" in navigator)) return;
  if (artworkUrl) URL.revokeObjectURL(artworkUrl);
  artworkUrl = t.artwork ? URL.createObjectURL(t.artwork) : null;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: t.title,
      artist: t.artist,
      album: "A Little World",
      artwork: artworkUrl ? [{ src: artworkUrl, sizes: "512x512", type: t.artwork?.type || "image/jpeg" }] : [],
    });
  } catch {}
}

function init() {
  if (initialised || typeof window === "undefined") return;
  initialised = true;
  const load = () =>
    db
      .getAll("tracks")
      .then((t) => {
        useMusic.setState({ tracks: sorted(t) });
        const { currentId } = useMusic.getState();
        if (currentId && !t.some((x) => x.id === currentId)) stop();
      })
      .catch(() => useMusic.setState({ tracks: [] }));
  load();
  onDbChange("tracks", load);
  useMusicPrefs.subscribe(applyVolume);
  useSettings.subscribe(applyVolume);
  setAudioKeepAlive(() => useMusic.getState().playing);
  useMusic.subscribe((s, prev) => {
    if (s.playing !== prev.playing) duckBackgroundMusic(s.playing);
  });
  if ("mediaSession" in navigator) {
    navigator.mediaSession.setActionHandler("play", () => toggle(true));
    navigator.mediaSession.setActionHandler("pause", () => toggle(false));
    navigator.mediaSession.setActionHandler("nexttrack", () => next());
    navigator.mediaSession.setActionHandler("previoustrack", () => prev());
  }
}

/** Load the playlist (call when the player UI mounts). */
export function initMusic() {
  init();
}

export async function play(id?: string) {
  init();
  const state = useMusic.getState();
  const targetId = id ?? state.currentId ?? useMusicPrefs.getState().lastTrackId ?? state.tracks?.[0]?.id;
  const t = state.tracks?.find((x) => x.id === targetId);
  if (!t) return;

  if (t.youtube) {
    const fresh = t.id !== state.currentId || !ytActive;
    if (fresh) {
      active?.pause();
      active = null;
      ytActive = true;
      useMusic.setState({ currentId: t.id, position: 0, duration: 0, loading: true, error: null, nowPlaying: null });
      useMusicPrefs.getState().set({ lastTrackId: t.id });
      setMediaSession(t);
    }
    try {
      const p = await ensureYouTube();
      // she may have picked something else while YouTube was loading
      if (useMusic.getState().currentId !== t.id || !ytActive) return;
      applyVolume();
      if (!fresh) p.playVideo();
      else if (t.youtube.videoId) p.loadVideoById(t.youtube.videoId);
      else if (t.youtube.playlistId) p.loadPlaylist({ list: t.youtube.playlistId, listType: "playlist", index: 0 });
    } catch (e) {
      useMusic.setState({ playing: false, loading: false, error: (e as Error).message });
    }
    return;
  }
  stopYouTube();

  if (t.id !== state.currentId || !active?.src) {
    active?.pause();
    if (currentUrl) {
      URL.revokeObjectURL(currentUrl);
      currentUrl = null;
    }
    let el: HTMLAudioElement;
    if (t.blob) {
      el = ensureLocalRouting();
      currentUrl = URL.createObjectURL(t.blob);
      el.src = currentUrl;
    } else {
      if (!remoteEl) remoteEl = makeEl();
      el = remoteEl;
      el.src = t.url ?? "";
    }
    active = el;
    applyVolume();
    useMusic.setState({ currentId: t.id, position: 0, duration: 0, loading: true, error: null });
    useMusicPrefs.getState().set({ lastTrackId: t.id });
    setMediaSession(t);
  }
  try {
    void getAudioContext()?.resume();
    await active!.play();
  } catch (e) {
    if ((e as DOMException).name !== "AbortError") useMusic.setState({ playing: false, loading: false });
  }
}

export function toggle(force?: boolean) {
  const s = useMusic.getState();
  const shouldPlay = force ?? !s.playing;
  if (shouldPlay) void play();
  else if (ytActive) yt?.pauseVideo();
  else active?.pause();
}

export function stop() {
  stopYouTube();
  active?.pause();
  if (active) active.removeAttribute("src");
  active = null;
  useMusic.setState({ currentId: null, playing: false, position: 0, duration: 0, loading: false });
}

function step(dir: 1 | -1, fromEnded = false) {
  const { tracks, currentId } = useMusic.getState();
  if (!tracks?.length) return;
  const { shuffle, repeat } = useMusicPrefs.getState();
  const i = tracks.findIndex((t) => t.id === currentId);
  let n: number;
  if (shuffle && tracks.length > 1) {
    do n = Math.floor(Math.random() * tracks.length);
    while (n === i);
  } else {
    n = i + dir;
    if (n >= tracks.length) {
      if (fromEnded && repeat === "off") {
        active?.pause();
        if (active) active.currentTime = 0;
        if (ytActive) yt?.seekTo(0, true);
        return;
      }
      n = 0;
    }
    if (n < 0) n = tracks.length - 1;
  }
  void play(tracks[n].id);
}

export function next() {
  // inside a YouTube playlist, go through its songs first
  const at = ytActive ? ytPlaylistAt() : null;
  if (at && at.index < at.count - 1) return yt!.nextVideo();
  step(1);
}

export function prev() {
  if (ytActive && yt) {
    const at = ytPlaylistAt();
    if (yt.getCurrentTime() > 3) yt.seekTo(0, true);
    else if (at && at.index > 0) yt.previousVideo();
    else step(-1);
    return;
  }
  if (active && active.currentTime > 3) {
    active.currentTime = 0;
    return;
  }
  step(-1);
}

function onEnded() {
  if (useMusicPrefs.getState().repeat === "one") {
    if (ytActive && yt) {
      yt.seekTo(0, true);
      yt.playVideo();
      return;
    }
    if (active) {
      active.currentTime = 0;
      void active.play();
      return;
    }
  }
  step(1, true);
}

export function seek(seconds: number) {
  if (!Number.isFinite(seconds)) return;
  if (ytActive) yt?.seekTo(Math.max(0, seconds), true);
  else if (active) active.currentTime = Math.max(0, seconds);
}

export function clearMusicError() {
  useMusic.setState({ error: null });
}

// ------------------------------------------------------------------ adding songs
export const MAX_SONG_BYTES = 80 * 1024 * 1024;
const STREAMING = /(spotify\.com|music\.apple\.com|youtube\.com|youtu\.be|soundcloud\.com|deezer\.com|tidal\.com|amazon\.[a-z.]+\/music|music\.youtube\.com)/i;

export function canPlayFile(file: File) {
  if (!file.type) return /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|webm)$/i.test(file.name);
  return !!new Audio().canPlayType(file.type);
}

/** Check a link before adding it: it must be a direct, playable audio file. */
export function probeLink(url: string): Promise<{ ok: true; duration: number } | { ok: false; reason: string }> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return Promise.resolve({ ok: false, reason: "That doesn't look like a web link." });
  }
  if (!/^https?:$/.test(parsed.protocol)) return Promise.resolve({ ok: false, reason: "Only http(s) links can be played." });
  if (STREAMING.test(parsed.host + parsed.pathname)) {
    return Promise.resolve({
      ok: false,
      reason: "Links to streaming apps like Spotify or Apple Music can't be played inside this little world. YouTube and YouTube Music links work, and so do song files.",
    });
  }
  return new Promise((resolve) => {
    const el = new Audio();
    el.preload = "metadata";
    const done = (r: { ok: true; duration: number } | { ok: false; reason: string }) => {
      window.clearTimeout(timer);
      el.removeAttribute("src");
      el.load();
      resolve(r);
    };
    const timer = window.setTimeout(() => done({ ok: false, reason: "That link took too long to answer. Check it opens as an audio file in your browser." }), 12000);
    el.addEventListener("loadedmetadata", () => done({ ok: true, duration: el.duration }));
    el.addEventListener("error", () => done({ ok: false, reason: "That link couldn't be played. It needs to point straight at an audio file (such as .mp3)." }));
    el.src = url;
  });
}
