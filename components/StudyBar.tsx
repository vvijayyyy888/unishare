"use client";

import type { StudyTool } from "@/lib/types";

// Monochrome line icons (24×24, stroke = currentColor) so they follow the theme.
const ICONS: Record<StudyTool, React.ReactNode> = {
  summary: <path d="M4 6h16M4 12h11M4 18h14" />,
  quiz: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.2a2.6 2.6 0 0 1 5 1c0 1.8-2.5 2.3-2.5 3.8M12 17.2h.01" />
    </>
  ),
  mindmap: (
    <>
      <circle cx="12" cy="5" r="2.2" />
      <circle cx="5" cy="19" r="2.2" />
      <circle cx="19" cy="19" r="2.2" />
      <path d="M12 7.2V12m0 0-5.5 5.2M12 12l5.5 5.2" />
    </>
  ),
  concepts: <path d="M9 18h6M10 21.5h4M12 2.5a6.5 6.5 0 0 0-3.8 11.8c.5.4.8 1 .8 1.7v.5h6V16c0-.7.3-1.3.8-1.7A6.5 6.5 0 0 0 12 2.5z" />,
  tutor: <path d="M20.5 12a8.5 8.5 0 0 1-12.4 7.6L3.5 21l1.4-4.4A8.5 8.5 0 1 1 20.5 12z" />,
};

export function ToolIcon({ tool, className = "h-4 w-4" }: { tool: StudyTool; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {ICONS[tool]}
    </svg>
  );
}

export const STUDY_TOOLS: { id: StudyTool; label: string }[] = [
  { id: "summary", label: "Summary" },
  { id: "quiz", label: "Quiz" },
  { id: "mindmap", label: "Mind map" },
  { id: "concepts", label: "Core concepts" },
  { id: "tutor", label: "AI Tutor" },
];

interface Props {
  active: StudyTool | null;
  onSelect: (tool: StudyTool) => void;
}

export default function StudyBar({ active, onSelect }: Props) {
  return (
    <div role="toolbar" aria-label="Study tools" className="flex flex-wrap gap-2">
      {STUDY_TOOLS.map((tool) => {
        const isActive = active === tool.id;
        return (
          <button
            key={tool.id}
            type="button"
            aria-pressed={isActive}
            onClick={() => onSelect(tool.id)}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-colors ${
              isActive
                ? "bg-primary text-on-primary"
                : "bg-secondary text-on-secondary hover:bg-secondary-hover"
            }`}
          >
            <ToolIcon tool={tool.id} />
            {tool.label}
          </button>
        );
      })}
    </div>
  );
}
