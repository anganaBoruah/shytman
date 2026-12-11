"use client";
/** Mounts whichever in-world app is open. Each app is loaded on first use. */
import { lazy, Suspense } from "react";
import { useGameStore, type AppId } from "@/store/gameStore";

const APPS: Record<AppId, React.LazyExoticComponent<() => React.ReactNode>> = {
  painting: lazy(() => import("./PaintingApp")),
  gallery: lazy(() => import("./GalleryApp")),
  journal: lazy(() => import("./JournalApp")),
  memories: lazy(() => import("./MemoryGallery")),
  music: lazy(() => import("./MusicPlayer")),
  instrument: lazy(() => import("./InstrumentApp")),
  settings: lazy(() => import("./SettingsApp")),
  letter: lazy(() => import("./LetterApp")),
  birthday: lazy(() => import("@/components/ui/BirthdayExperience")),
};

function Loading() {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/10 backdrop-blur-[2px]">
      <div className="paper rounded-full px-5 py-2 font-hand text-xl text-ink/70">one moment…</div>
    </div>
  );
}

export function AppHost() {
  const openApp = useGameStore((s) => s.openApp);
  if (!openApp) return null;
  const App = APPS[openApp];
  return (
    <Suspense fallback={<Loading />}>
      <App key={openApp} />
    </Suspense>
  );
}
