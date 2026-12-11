/** Which mailbox letters have been opened (stored locally, included in backups). */
import { create } from "zustand";
import { db } from "./database";
import { MAILBOX_LETTERS } from "@/config/messages";

const KEY = "letters-read";

export const useLetters = create<{ read: string[]; loaded: boolean }>(() => ({ read: [], loaded: false }));

let loading: Promise<void> | null = null;
export function loadLetters() {
  if (!loading) {
    loading = db.getKV<string[]>(KEY, []).then((read) => useLetters.setState({ read: Array.isArray(read) ? read : [], loaded: true }));
  }
  return loading;
}

export function hasUnreadLetters(read: string[]) {
  return MAILBOX_LETTERS.some((l) => !read.includes(l.id));
}

/** The next letter to deliver: the first unread one, otherwise a re-read of an old favourite. */
export function nextMailboxLetter(read: string[]) {
  const unread = MAILBOX_LETTERS.find((l) => !read.includes(l.id));
  if (unread) return { letter: unread, isNew: true };
  return { letter: MAILBOX_LETTERS[Math.floor(Math.random() * MAILBOX_LETTERS.length)], isNew: false };
}

export function markLetterRead(id: string) {
  const { read } = useLetters.getState();
  if (read.includes(id)) return;
  const next = [...read, id];
  useLetters.setState({ read: next });
  void db.setKV(KEY, next).catch(() => {});
}
