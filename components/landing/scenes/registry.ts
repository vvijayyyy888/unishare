import type { FeatureId } from "@/lib/landing";
import BrowseScene, { browseSpec } from "./BrowseScene";
import ConceptsScene, { conceptsSpec } from "./ConceptsScene";
import ConvertScene, { convertSpec } from "./ConvertScene";
import LibraryScene, { librarySpec } from "./LibraryScene";
import MindMapScene, { mindmapSpec } from "./MindMapScene";
import QuizScene, { quizSpec } from "./QuizScene";
import SummaryScene, { summarySpec } from "./SummaryScene";
import type { SceneProps } from "./timeline";
import TutorScene, { tutorSpec } from "./TutorScene";
import UploadScene, { uploadSpec } from "./UploadScene";
import VisibilityScene, { visibilitySpec } from "./VisibilityScene";

export interface SceneEntry {
  /** The story's length in ms, with about a second's hold on the final frame. */
  duration: number;
  /** Where each of the three steps starts (0–1). */
  steps: readonly number[];
  Component: React.ComponentType<SceneProps>;
}

/** One scene per feature (components/landing/scenes/*Scene.tsx). Only the active one is mounted. */
export const SCENES: Record<FeatureId, SceneEntry> = {
  browse: { ...browseSpec, Component: BrowseScene },
  upload: { ...uploadSpec, Component: UploadScene },
  summary: { ...summarySpec, Component: SummaryScene },
  quiz: { ...quizSpec, Component: QuizScene },
  mindmap: { ...mindmapSpec, Component: MindMapScene },
  concepts: { ...conceptsSpec, Component: ConceptsScene },
  tutor: { ...tutorSpec, Component: TutorScene },
  library: { ...librarySpec, Component: LibraryScene },
  convert: { ...convertSpec, Component: ConvertScene },
  visibility: { ...visibilitySpec, Component: VisibilityScene },
};
