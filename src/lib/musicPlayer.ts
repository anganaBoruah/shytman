/**
 * The player's own music. A single engine for the whole page so songs keep
 * playing after the player window is closed, while walking around, and while
 * the tab is in the background or the phone is locked (like a music app).
 *
 * Uploaded and linked songs play through one plain <audio> element, never
 * through the world's Web Audio graph: phones keep a media element playing in
 * the background (with lock-screen controls), but pause Web Audio. The
 * visualiser listens in through captureStream() where the browser has it.
 * YouTube / YouTube Music songs play in YouTube's own embedded player (see
 * youtube.ts and YouTubeDock).
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { db, onDbChange, type Track } from "./database";
import { getAudioContext, duckBackgroundMusic } from "./audio";
import { loadYouTubeApi, youTubeErrorMessage, YT_STATE, type YTPlayer, type YouTubeRef } from "./youtube";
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
/** The one <audio> element every song file and link plays through (one element, so moving on to the next song is allowed in the background). */
let audioEl: HTMLAudioElement | null = null;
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

// The visualiser's ear: a copy of the element's sound (captureStream leaves the
// element itself playing normally). Chrome, Edge and Android have it; elsewhere
// the visualiser shows a gentle stand-in.
let analyser: AnalyserNode | null = null;
let captured: MediaStream | null = null;
let tap: MediaStreamAudioSourceNode | null = null;
let tapTrack: MediaStreamTrack | null = null;

export function getAnalyser(): AnalyserNode | null {
  // only uploaded songs: links are usually on other sites, which can't be listened in on
  if (!active || !currentUrl) return null;
  const ctx = getAudioContext();
  const el = active as HTMLAudioElement & { captureStream?: () => MediaStream };
  if (!ctx || ctx.state !== "running" || typeof el.captureStream !== "function") return null;
  try {
    if (analyser && analyser.context !== ctx) analyser = tapTrack = null;
    captured ??= el.captureStream();
    // each new song gets a new track in the captured stream
    const track = captured.getAudioTracks()[0];
    if (!track) return null;
    if (track !== tapTrack) {
      if (!analyser) {
        analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.82;
        const silent = ctx.createGain();
        silent.gain.value = 0;
        analyser.connect(silent).connect(ctx.destination);
      }
      tap?.disconnect();
      tap = ctx.createMediaStreamSource(new MediaStream([track]));
      tap.connect(analyser);
      tapTrack = track;
    }
    return analyser;
  } catch {
    return null;
  }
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
              // one blocked or deleted song in a playlist shouldn't end the playlist: skip it
              const at = ytPlaylistAt();
              if (at && at.index < at.count - 1) return p.nextVideo();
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
    // YouTube says "ended" after every song of a playlist, and moves on to the
    // next one by itself: only the end of the last one moves the player along
    const at = ytPlaylistAt();
    if (at && at.index < at.count - 1 && useMusicPrefs.getState().repeat !== "one") return;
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

/**
 * YouTube quietly ignores a playlist it won't open (private, Liked music, auto
 * mixes): no error, and the last song just carries on. So after loading, check
 * the player really switched, and say so if it didn't.
 */
let ytWatch = 0;
function watchYouTubeLoad(trackId: string, ref: YouTubeRef, listBefore: string[] | null, samePlaylist: boolean) {
  window.clearInterval(ytWatch);
  const started = Date.now();
  const before = JSON.stringify(listBefore);
  ytWatch = window.setInterval(() => {
    const s = useMusic.getState();
    if (!ytActive || !yt || s.currentId !== trackId || s.error) return window.clearInterval(ytWatch);
    const list = yt.getPlaylist();
    const switched = ref.videoId ? yt.getVideoData()?.video_id === ref.videoId : !!list?.length && (samePlaylist || JSON.stringify(list) !== before);
    if (switched) return window.clearInterval(ytWatch);
    if (Date.now() - started < 10000) return;
    // let go of the player completely, so pressing play again tries this song afresh
    // (rather than resuming whatever YouTube still has loaded)
    stopYouTube();
    useMusic.setState({
      playing: false,
      loading: false,
      error: ref.playlistId
        ? "YouTube wouldn't open this playlist. Only public or unlisted playlists can play here: private playlists, Liked music and the automatic “Mix” playlists can't. In YouTube Music you can set a playlist to Public or Unlisted, or add its songs one by one."
        : "YouTube couldn't open this song right now. Check the link, or try another version of the song.",
    });
  }, 500);
}

function stopYouTube() {
  if (!ytActive) return;
  ytActive = false;
  window.clearInterval(ytPoll);
  window.clearInterval(ytWatch);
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
  const s = useSettings.getState();
  const outside = s.muted ? 0 : Math.min(1, v * s.musicVolume * s.masterVolume);
  if (audioEl) audioEl.volume = outside;
  if (yt) {
    if (outside === 0) yt.mute();
    else {
      yt.unMute();
      yt.setVolume(Math.round(outside * 100));
    }
  }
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
  useMusic.subscribe((s, prev) => {
    if (s.playing !== prev.playing) duckBackgroundMusic(s.playing);
    if (s.playing !== prev.playing || s.duration !== prev.duration || s.currentId !== prev.currentId) updateLockScreen();
  });
  // the lock screen / notification / media keys drive the player like a music app
  if ("mediaSession" in navigator) {
    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      ["play", () => toggle(true)],
      ["pause", () => toggle(false)],
      ["stop", () => stop()],
      ["nexttrack", () => next()],
      ["previoustrack", () => prev()],
      ["seekto", (d) => d.seekTime != null && seek(d.seekTime)],
    ];
    for (const [action, fn] of handlers) {
      try {
        navigator.mediaSession.setActionHandler(action, fn);
      } catch {
        // this browser doesn't offer that button
      }
    }
  }
}

/** Keep the lock screen's play state and progress bar in step. */
function updateLockScreen() {
  if (!("mediaSession" in navigator)) return;
  const { playing, currentId, position, duration } = useMusic.getState();
  navigator.mediaSession.playbackState = currentId ? (playing ? "playing" : "paused") : "none";
  try {
    if (currentId && duration > 0) navigator.mediaSession.setPositionState({ duration, position: Math.min(position, duration), playbackRate: 1 });
    else navigator.mediaSession.setPositionState();
  } catch {}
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
    const prevPlaylist = ytActive ? currentTrack()?.youtube?.playlistId : undefined;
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
      else {
        const listBefore = p.getPlaylist();
        // stop the last song first, so it can never carry on under the new one's name
        p.stopVideo();
        if (t.youtube.videoId) p.loadVideoById(t.youtube.videoId);
        else if (t.youtube.playlistId) p.loadPlaylist({ list: t.youtube.playlistId, listType: "playlist", index: 0 });
        watchYouTubeLoad(t.id, t.youtube, listBefore, !!prevPlaylist && prevPlaylist === t.youtube.playlistId);
      }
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
    const el = (audioEl ??= makeEl());
    if (t.blob) {
      currentUrl = URL.createObjectURL(t.blob);
      el.src = currentUrl;
    } else el.src = t.url ?? "";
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
  useMusic.setState({ currentId: null, playing: false, position: 0, duration: 0, loading: false, error: null });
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
  useMusic.setState({ position: Math.max(0, seconds) });
  updateLockScreen();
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
