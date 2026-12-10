export const SECTORS = [
  "Computer Science",
  "Medicine",
  "Law",
  "Business",
  "Engineering",
  "Natural Sciences",
  "Humanities",
] as const;

export type Sector = (typeof SECTORS)[number];

import type { MaterialType } from "./constants";

export type { MaterialType };

export type UploaderRole = "student" | "professor";

import type { PreviewState } from "./file-preview";
import type { MaterialLanguage, ModerationStatus, Term } from "./supabase/database.types";
import type { ContentFileType, FileType } from "./file-types";

export type { ContentFileType, FileType, MaterialLanguage, Term };

/** One file of a material: a single upload has one, a ZIP upload has one per chosen file. */
export interface MaterialFile {
  id: string;
  name: string;
  type: ContentFileType;
  path: string;
  sizeBytes: number;
  /** App URL of the original (redirects to a short-lived signed URL), for viewing and downloading. */
  url: string;
  /** This file's own extracted text (the material's `content` combines all files). */
  text: string;
  /** PowerPoint and Word files: the state of their PDF preview. Undefined for other types. */
  preview?: PreviewState;
}

export interface Material {
  id: string;
  title: string;
  /** The course as shown ("CS201 · Data Structures"), or free text from before courses existed. */
  course?: string;
  /** Set when the material is linked to a course from the list. */
  courseId?: string;
  /** The university the material comes from (its uploader's unless they chose another), in English. */
  university?: string;
  universityId?: string;
  professorName?: string;
  academicYear?: number;
  term?: Term;
  /** Detected from the text unless the uploader chose one. */
  language?: MaterialLanguage;
  sector: Sector;
  materialType: MaterialType;
  /** The uploader's current role (from their profile). */
  role: UploaderRole;
  uploaderId: string;
  uploaderName: string;
  description: string;
  /** ISO 8601 timestamp */
  uploadedAt: string;
  sizeBytes: number;
  fileName: string;
  fileType: FileType;
  /** Path of the original file inside the "documents" storage bucket. */
  filePath: string;
  /** "private": only the uploader can see it, its files and its AI results. */
  visibility: Visibility;
  /** "hidden" (pending review) or "removed": only the uploader and admins can see it. */
  moderationStatus: ModerationStatus;
  /** Why it was hidden or removed, in generic words for the uploader. */
  moderationReason?: string;
  /** Text extracted from the document, used for preview and AI tools. Empty in list views. */
  content: string;
}

export interface Profile {
  id: string;
  fullName: string;
  role: UploaderRole;
  /** The university's English name ("" when none). */
  university: string;
  /** Null when none is set, or before add_courses.sql. */
  universityId: string | null;
  universityNameKo: string | null;
  createdAt: string;
}

// ---- Filters ----

export type RoleFilter = "all" | UploaderRole;
export type DateFilter = "any" | "24h" | "7d" | "30d";
export type SortOrder = "newest" | "oldest";

export type Visibility = "public" | "private";
export type VisibilityFilter = "all" | Visibility;

export interface MaterialFilters {
  query: string;
  sector: Sector | "all";
  materialType: MaterialType | "all";
  role: RoleFilter;
  date: DateFilter;
  sort: SortOrder;
  /** Only used on My uploads (everywhere else lists public materials only). */
  visibility: VisibilityFilter;
  /** A university name (matched ignoring case), or "all". */
  university: string;
  // Browse (add_courses.sql). Unset or null: not filtered.
  universityId?: string | null;
  courseId?: string | null;
  /** A professor's name, matched ignoring case, spaces and punctuation. */
  professor?: string | null;
  year?: number | null;
  term?: Term | null;
  language?: MaterialLanguage | null;
}

// ---- Study tools ----

export type StudyTool = "summary" | "quiz" | "mindmap" | "concepts" | "tutor";

/** Tools that produce a one-shot result via `generate()`. Summary, quiz and tutor have their own generators. */
export type GeneratedTool = "mindmap" | "concepts";

/** Used only by the offline placeholder in ai-placeholder.ts. */
export type SummaryLength = "short" | "standard" | "detailed";

/**
 * The old paragraph summary, used only by the offline placeholder. The app's
 * summary is the structured `StudySummary` in lib/ai/schemas.ts.
 */
export interface StudySummary {
  /** What the document is about, in one sentence. */
  oneSentence: string;
  /** Connected paragraphs of 2–4 short sentences, one main idea each. */
  paragraphs: string[];
  /** The single most important point, in one sentence. */
  takeaway: string;
  /** 3–5 terms to bold (first occurrence only). */
  keyTerms: string[];
}

export type QuizDifficulty = "easy" | "medium" | "hard";

export interface QuizQuestion {
  question: string;
  options: string[];
  answerIndex: number;
  explanation: string;
  difficulty: QuizDifficulty;
  /** Short name of the concept or fact the question tests, e.g. "Big-O". */
  topic: string;
}

export interface MindMapNode {
  label: string;
  /** One short sentence, shown in a popover. */
  note?: string;
  marker?: "important" | "question" | "idea" | "example" | "warning";
  /** A summary of this topic's sub-points, drawn as a bracket beside them. */
  summary?: string;
  children?: MindMapNode[];
}

export interface Concept {
  term: string;
  definition: string;
  whyItMatters: string;
}

export interface ToolResultMap {
  mindmap: MindMapNode;
  concepts: Concept[];
}

// ---- AI tutor ----

/**
 * Conversation state the tutor attaches to its own messages, so the next reply
 * can follow on (e.g. grading a "Quiz me" answer). A real model reads the whole
 * history instead, so it can ignore this.
 */
export interface TutorMeta {
  /** Concept the message was about, for follow-ups like "explain simpler". */
  topic?: string;
  /** The tutor asked a check-your-understanding question about `topic`. */
  awaitingCheck?: boolean;
  /** A "Quiz me" question waiting for the student's answer. */
  quiz?: { term: string; options: string[]; answerIndex: number; asked: string[]; correct: number; total: number };
  /** Final score of a finished "Quiz me" round. */
  quizResult?: { correct: number; total: number };
}

/** A page the tutor's answer cites, from the parts of the material it was given. */
export interface Citation {
  page: number;
  /** Which file, for a material with several (`file`: its name). */
  fileId?: string;
  file?: string;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  /** Pages shown under a tutor answer (long materials with page numbers). */
  citations?: Citation[];
  /** Clickable follow-ups shown under a tutor message. */
  suggestions?: string[];
  meta?: TutorMeta;
  /** An error shown in place of a reply. */
  failed?: boolean;
  /** The student pressed Stop: what was written so far is kept, but it isn't part of the saved chat. */
  stopped?: boolean;
  /** The answer is complete but couldn't be saved to the chat history. */
  unsaved?: boolean;
}

