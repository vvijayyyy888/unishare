// The mock sidebar stub in each feature scene (SceneChrome.tsx): the same items, in the
// same order, with the same labels and icons as the app's real sidebar
// (components/SidebarNav.tsx), except "Home", which the scenes leave out. Copied, not
// invented: tests/unit/scene-nav.test.ts renders every scene and compares its sidebar with
// the real one, so they can't drift apart. If the app's sidebar changes, change this list
// with it.

/** The item names, so a scene can only highlight an item that exists. */
export type NavLabel = "Browse" | "Books" | "Library" | "My uploads" | "Upload" | "Convert files";

export const NAV: { label: NavLabel; icon: React.ReactNode }[] = [
  {
    label: "Browse",
    icon: (
      <>
        <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
        <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
        <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
        <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
      </>
    ),
  },
  {
    label: "Books",
    // Open book
    icon: <path d="M12 6.5C10.4 5.1 8 4.5 3.5 4.5v13c4.5 0 6.9.6 8.5 2 1.6-1.4 4-2 8.5-2v-13c-4.5 0-6.9.6-8.5 2zm0 0v13" />,
  },
  {
    label: "Library",
    // Bookmark: what you saved
    icon: <path d="M6.5 3.5h11a1 1 0 0 1 1 1V21l-6.5-4.2L5.5 21V4.5a1 1 0 0 1 1-1z" />,
  },
  {
    label: "My uploads",
    // Folder with a person: your own files
    icon: (
      <>
        <path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />
        <circle cx="12" cy="12.5" r="1.8" />
        <path d="M8.8 17.2a3.4 3.4 0 0 1 6.4 0" />
      </>
    ),
  },
  {
    label: "Upload",
    icon: <path d="M12 15V4m0 0-4 4m4-4 4 4M4.5 15v3a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3" />,
  },
  {
    label: "Convert files",
    icon: <path d="M4 8h13m0 0-3.5-3.5M17 8l-3.5 3.5M20 16H7m0 0 3.5-3.5M7 16l3.5 3.5" />,
  },
];
