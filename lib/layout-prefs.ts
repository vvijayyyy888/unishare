// Layout preferences: the main sidebar (open / collapsed to icons, optionally opening on
// hover) and, on material pages, the file pane (shown / collapsed). Remembered per device in
// localStorage.
//
// The state lives on <html> as data-sidebar="closed" (with data-sidebar-hover when the rail
// opens on hover) / data-file-pane="collapsed", set before the first paint by `layoutScript`
// (like the theme), so pages never flash the wrong layout. CSS in globals.css lays everything
// out from these attributes; React only reads and flips them.
// No "use client": the server layout imports `layoutScript`.

export const SIDEBAR_KEY = "unishare:sidebar";
/** "on" when the collapsed sidebar should open on hover. Kept apart, so the toggle can come back to it. */
export const SIDEBAR_HOVER_KEY = "unishare:sidebar-hover";
export const FILE_PANE_KEY = "unishare:file-pane";

/**
 * Runs in <head> before first paint. No saved choice yet: the sidebar is open,
 * except on material pages, which start with it collapsed for a larger view.
 */
export const layoutScript = `(function(){try{var r=document.documentElement,s=null,h=null,f=null;try{s=localStorage.getItem(${JSON.stringify(
  SIDEBAR_KEY,
)});h=localStorage.getItem(${JSON.stringify(SIDEBAR_HOVER_KEY)});f=localStorage.getItem(${JSON.stringify(
  FILE_PANE_KEY,
)})}catch(e){}if(s==="closed"||(s===null&&location.pathname.indexOf("/materials/")===0))r.setAttribute("data-sidebar","closed");if(h==="on")r.setAttribute("data-sidebar-hover","");if(f==="collapsed")r.setAttribute("data-file-pane","collapsed")}catch(e){}})()`;

// ---- Browser-side store ----

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

export function subscribeLayout(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private mode or storage blocked: the choice lasts for this visit only.
  }
};

/** Whether the main sidebar is open (on wide screens; phones use the menu drawer). */
export function isSidebarOpen(): boolean {
  return document.documentElement.dataset.sidebar !== "closed";
}

/** Open the main sidebar, or collapse it to icons. `remember: false` is for page defaults, not the student's choice. */
export function setSidebarOpen(open: boolean, { remember = true } = {}) {
  const root = document.documentElement;
  if (open) delete root.dataset.sidebar;
  else root.dataset.sidebar = "closed";
  if (remember) write(SIDEBAR_KEY, open ? "open" : "closed");
  notify();
}

export function toggleSidebar() {
  setSidebarOpen(!isSidebarOpen());
}

/** The three choices of the sidebar control (components/SidebarToggle.tsx). */
export type SidebarMode = "expanded" | "collapsed" | "hover";

export function sidebarMode(): SidebarMode {
  if (isSidebarOpen()) return "expanded";
  return document.documentElement.dataset.sidebarHover === undefined ? "collapsed" : "hover";
}

export function setSidebarMode(mode: SidebarMode) {
  // "Expanded" leaves the rail's own choice alone: collapsing again returns to it.
  if (mode !== "expanded") {
    const root = document.documentElement;
    if (mode === "hover") root.dataset.sidebarHover = "";
    else delete root.dataset.sidebarHover;
    write(SIDEBAR_HOVER_KEY, mode === "hover" ? "on" : "off");
  }
  setSidebarOpen(mode === "expanded");
}

// Material pages start with the sidebar collapsed until the student has chosen.
let materialPages = 0;

/** Call when a material page appears; returns the function to call when it goes away. */
export function enterMaterialPage(): () => void {
  materialPages++;
  if (read(SIDEBAR_KEY) === null) setSidebarOpen(false, { remember: false });
  return () => {
    materialPages--;
    // Wait a moment: going from one material straight to another shouldn't open and close it.
    setTimeout(() => {
      if (materialPages === 0 && read(SIDEBAR_KEY) === null) setSidebarOpen(true, { remember: false });
    }, 0);
  };
}

/** Whether the file pane of a material page is collapsed (wide screens only). */
export function isFilePaneCollapsed(): boolean {
  return document.documentElement.dataset.filePane === "collapsed";
}

export function setFilePaneCollapsed(collapsed: boolean) {
  const root = document.documentElement;
  if (collapsed) root.dataset.filePane = "collapsed";
  else delete root.dataset.filePane;
  write(FILE_PANE_KEY, collapsed ? "collapsed" : "open");
  notify();
}

/** "⌘" on Apple devices, "Ctrl" elsewhere (for tooltips). */
export function isApple(): boolean {
  return /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
}
