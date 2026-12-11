/**
 * Words found around the village. All of these are meant to be edited:
 * the letters below are gentle starting drafts, so make them your own.
 */

/** Little things the cherry tree says, now and then. */
export const TREE_WHISPERS = [
  "Take your time.",
  "There's no rush.",
  "Make something beautiful today.",
  "The petals fall at their own pace. So can you.",
  "You're allowed to just sit here for a while.",
  "Little things count too.",
  "Breathe in… and out.",
];

/** Said by the tree once in a while instead of a whisper (the "special message"). */
export const TREE_SPECIAL = "This tree grew here just for you. It's glad you came.";

export interface Letter {
  /** Short label on the envelope. */
  label: string;
  greeting?: string;
  paragraphs: string[];
  signoff?: string;
  /** Envelope / paper accent colour. */
  tint?: string;
}

/** Letters waiting in the mailbox, delivered one at a time (unread first). */
export const MAILBOX_LETTERS: Array<{ id: string } & Letter> = [
  {
    id: "mail-welcome",
    label: "Welcome",
    greeting: "Hello, you ✿",
    paragraphs: [
      "Welcome to your little world. Everything here is yours: the studio, the journal, the memory house and the music room.",
      "There's nothing you have to do and nowhere you have to be. Wander, make things, or just sit under the tree and watch the petals.",
    ],
    signoff: "See you around the village",
    tint: "#f4b6c2",
  },
  {
    id: "mail-frogs",
    label: "About the frogs",
    greeting: "A small note about the frogs",
    paragraphs: [
      "They're a friendly bunch. One sleeps on a mushroom, one guards this very mailbox, and one has dressed up for a special occasion.",
      "If you say hello, most of them will say hello back. The little one following you around is called Ghonokanti.",
    ],
    signoff: "Ribbit (that means 'with love')",
    tint: "#9dbb86",
  },
  {
    id: "mail-make",
    label: "For a creative day",
    greeting: "On days when you want to make something",
    paragraphs: [
      "The easel is always ready, the guitar is always in tune, and the journal never minds what you write.",
      "Nothing you make here has to be perfect. It only has to be yours.",
    ],
    tint: "#c3b3dc",
  },
];

/** Hidden notes found around the world, opened by id. */
export const HIDDEN_NOTES: Record<string, Letter> = {
  "tree-note": {
    label: "Behind the tree",
    greeting: "You found it!",
    paragraphs: ["A hidden birthday wish, tucked behind a tree: may this year be full of colour, music, and things that make you smile without trying."],
    signoff: "Happy birthday ✿",
    tint: "#f6d77d",
  },
  "secret-painting": {
    label: "On the back of the canvas",
    greeting: "Written on the back of the canvas",
    paragraphs: ["Every artist keeps one canvas turned to the wall: the one that's still waiting for its idea.", "This one's yours whenever you're ready."],
    tint: "#e8848f",
  },
  "music-note": {
    label: "A folded note",
    greeting: "A note tucked by the speaker",
    paragraphs: ["Play the song you love most, as loud as you like. Then play it again.", "(The frogs have requested an encore.)"],
    tint: "#a9d3ea",
  },
};
