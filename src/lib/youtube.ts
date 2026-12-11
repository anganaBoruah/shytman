/**
 * YouTube and YouTube Music songs, played through YouTube's official embedded
 * player (the IFrame Player API). YouTube Music links use the same video and
 * playlist ids as YouTube, so a "Share → Copy link" from either app works.
 *
 * YouTube's terms require the player to stay visible while it plays (at least
 * 200×200), so the iframe lives in YouTubeDock, which is always on screen
 * while a YouTube song is current. It loads from youtube-nocookie.com.
 */

export interface YouTubeRef {
  videoId?: string;
  playlistId?: string;
}

const ID = /^[\w-]{11}$/;

/** Read a YouTube / YouTube Music link. Returns null if it isn't one we can play. */
export function parseYouTubeLink(raw: string): YouTubeRef | { error: string } | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(www|m)\./, "");
  if (!["youtube.com", "music.youtube.com", "youtu.be", "youtube-nocookie.com"].includes(host)) return null;
  const list = u.searchParams.get("list") ?? undefined;
  let v = u.searchParams.get("v") ?? undefined;
  if (host === "youtu.be") v = u.pathname.slice(1).split("/")[0];
  const m = u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{11})/);
  if (m) v = m[1];
  if (v && ID.test(v)) {
    // a song shared from inside a playlist is still just that song
    return { videoId: v };
  }
  if (list === "LM" || list === "LL") {
    return { error: "Liked music is private to your account, so it can't play here. Make a playlist of those songs, set it to Public or Unlisted, and share that link instead." };
  }
  if (list && /^[\w-]{10,}$/.test(list)) return { playlistId: list };
  if (host === "music.youtube.com" && u.pathname.startsWith("/browse")) {
    return { error: "Album and artist pages can't be played directly. Open the album, tap ⋮ → Share → Copy link, and paste that instead." };
  }
  return { error: "That YouTube link doesn't point at a song or a playlist. Use Share → Copy link on a song or playlist." };
}

export function youTubeThumbnail(ref: YouTubeRef | undefined) {
  return ref?.videoId ? `https://i.ytimg.com/vi/${ref.videoId}/hqdefault.jpg` : null;
}

// ------------------------------------------------------------------ the IFrame API (just what we use)

export interface YTPlayer {
  loadVideoById(id: string): void;
  loadPlaylist(opts: { list: string; listType: "playlist"; index?: number }): void;
  playVideo(): void;
  pauseVideo(): void;
  stopVideo(): void;
  seekTo(s: number, allowSeekAhead: boolean): void;
  nextVideo(): void;
  previousVideo(): void;
  setVolume(v: number): void;
  mute(): void;
  unMute(): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlaylist(): string[] | null;
  getPlaylistIndex(): number;
  getVideoData(): { title?: string; author?: string; video_id?: string };
  destroy(): void;
}

interface YTNamespace {
  Player: new (
    el: HTMLElement,
    opts: {
      host?: string;
      width?: number | string;
      height?: number | string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: () => void;
        onStateChange?: (e: { data: number }) => void;
        onError?: (e: { data: number }) => void;
      };
    },
  ) => YTPlayer;
}

export const YT_STATE = { ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 } as const;

let apiPromise: Promise<YTNamespace> | null = null;

/** Load the IFrame API script once. */
export function loadYouTubeApi(): Promise<YTNamespace> {
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    const w = window as unknown as { YT?: YTNamespace & { loaded?: number }; onYouTubeIframeAPIReady?: () => void };
    if (w.YT?.Player) return resolve(w.YT);
    const prev = w.onYouTubeIframeAPIReady;
    w.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve(w.YT!);
    };
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.async = true;
    s.onerror = () => {
      apiPromise = null;
      reject(new Error("YouTube couldn't be reached. Check the internet connection."));
    };
    document.head.appendChild(s);
  });
  return apiPromise;
}

/** Why a video wouldn't play, in plain words. */
export function youTubeErrorMessage(code: number) {
  if (code === 101 || code === 150 || code === 153) return "The owner of this song doesn't allow it to be played outside YouTube. Try another version of it (an official audio or lyric video often works).";
  if (code === 100) return "This song isn't on YouTube any more, or it's private.";
  if (code === 2) return "That YouTube link looks broken.";
  return "YouTube couldn't play this song right now.";
}
