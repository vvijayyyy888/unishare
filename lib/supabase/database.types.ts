// Hand-written to match supabase/schema.sql. If the schema grows, regenerate with
// `npx supabase gen types typescript --project-id <id>` and replace this file.

export type UserRole = "student" | "professor";

export type ModerationStatus = "active" | "hidden" | "removed";
export type ReportReason = "copyright" | "wrong" | "inappropriate" | "spam" | "other";
export type ReportStatus = "open" | "reviewing" | "actioned" | "dismissed";
export type AppealStatus = "open" | "approved" | "rejected";
export type ModerationAction =
  | "dismiss"
  | "hide"
  | "remove"
  | "restore"
  | "auto_hide"
  | "strike"
  | "block_uploads"
  | "unblock_uploads"
  | "mark_abusive"
  | "unmark_abusive"
  | "approve_appeal"
  | "reject_appeal";

/** Academic term, on the Korean calendar (add_courses.sql). */
export type Term = "spring" | "summer" | "fall" | "winter";
/** A material's language: detected from its text unless the uploader chose one. */
export type MaterialLanguage = "ko" | "en" | "mixed" | "other";
export type UniversityKind = "national" | "public" | "private" | "special";

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          full_name: string;
          role: UserRole;
          /** The linked university's English name (kept in step by a trigger), or a name typed before add_courses.sql. */
          university: string | null;
          university_id: string | null;
          created_at: string;
          /** Moderation flags: readable and writable by the service role only (add_moderation.sql). */
          is_admin: boolean;
          upload_strikes: number;
          uploads_blocked: boolean;
          needs_review: boolean;
          reports_ignored: boolean;
        };
        Insert: {
          id: string;
          full_name?: string;
          role?: UserRole;
          university?: string | null;
          university_id?: string | null;
          created_at?: string;
        };
        Update: {
          full_name?: string;
          role?: UserRole;
          university?: string | null;
          university_id?: string | null;
          /** Service role only. */
          is_admin?: boolean;
          upload_strikes?: number;
          uploads_blocked?: boolean;
          needs_review?: boolean;
          reports_ignored?: boolean;
        };
        Relationships: [
          { foreignKeyName: "profiles_university_id_fkey"; columns: ["university_id"]; isOneToOne: false; referencedRelation: "universities"; referencedColumns: ["id"] },
        ];
      };
      universities: {
        Row: {
          id: string;
          /** English name (or the name as a user entered it). */
          name: string;
          name_ko: string | null;
          /** Short and former names, for search only. */
          aliases: string[];
          region: string | null;
          kind: UniversityKind | null;
          /** From the official list or checked by an admin; false when a user added it. */
          verified: boolean;
          created_by: string | null;
          created_at: string;
          name_key: string | null;
          name_ko_key: string | null;
          search_keys: string;
        };
        /** Clients may set only the names; it starts unverified. */
        Insert: { name: string; name_ko?: string | null };
        /** Admins only (Row Level Security). */
        Update: { name?: string; name_ko?: string | null; aliases?: string[]; region?: string | null; kind?: UniversityKind | null; verified?: boolean };
        Relationships: [];
      };
      courses: {
        Row: {
          id: string;
          university_id: string;
          code: string | null;
          name: string;
          name_ko: string | null;
          created_by: string | null;
          created_at: string;
          code_key: string | null;
          name_key: string | null;
          name_ko_key: string | null;
        };
        Insert: { university_id: string; code?: string | null; name: string; name_ko?: string | null };
        /** Admins only (Row Level Security). */
        Update: { university_id?: string; code?: string | null; name?: string; name_ko?: string | null };
        Relationships: [
          { foreignKeyName: "courses_university_id_fkey"; columns: ["university_id"]; isOneToOne: false; referencedRelation: "universities"; referencedColumns: ["id"] },
        ];
      };
      /** Each user's saved "My courses" (their own rows only). */
      profile_courses: {
        Row: { user_id: string; course_id: string; created_at: string };
        /** user_id is always the signed-in user (database default). */
        Insert: { course_id: string };
        Update: never;
        Relationships: [
          { foreignKeyName: "profile_courses_course_id_fkey"; columns: ["course_id"]; isOneToOne: false; referencedRelation: "courses"; referencedColumns: ["id"] },
        ];
      };
      /** Dormant: the Pro early-access list was removed on 2026-12-01. The table stays, but nothing uses it. */
      plan_interest: {
        Row: { user_id: string; plan: "free" | "pro"; created_at: string };
        /** user_id defaults to the signed-in user. Rows can't be updated or deleted by clients. */
        Insert: { user_id?: string; plan: "free" | "pro" };
        Update: never;
        Relationships: [];
      };
      /** Appearance saved to the account (add_settings_feedback.sql): own row only, no delete. */
      user_settings: {
        /** timezone: add_activity_heatmap.sql. */
        Row: { user_id: string; settings: { theme?: "light" | "dark" | "system"; textSize?: "xs" | "s" | "m" | "l" | "xl"; font?: string }; timezone: string; updated_at: string };
        Insert: { user_id?: string; settings?: { theme?: "light" | "dark" | "system"; textSize?: "xs" | "s" | "m" | "l" | "xl"; font?: string }; timezone?: string };
        Update: { settings?: { theme?: "light" | "dark" | "system"; textSize?: "xs" | "s" | "m" | "l" | "xl"; font?: string }; timezone?: string };
        Relationships: [];
      };
      /** The activity heatmap (add_activity_heatmap.sql): counts per day, own rows only; written by record_activity. */
      user_activity_days: {
        Row: { user_id: string; day: string; total: number; breakdown: Partial<Record<"view" | "generate" | "tutor" | "upload" | "save", number>>; updated_at: string };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      /** Settings → Feedback (add_settings_feedback.sql): users add their own, only admins read. */
      feedback: {
        Row: { id: string; user_id: string; category: "bug" | "idea" | "content" | "other"; message: string; contact_ok: boolean; created_at: string };
        Insert: { user_id?: string; category: "bug" | "idea" | "content" | "other"; message: string; contact_ok?: boolean };
        Update: never;
        Relationships: [];
      };
      /** AI Tutor chat history (add_tutor_messages.sql): own rows only; added, never edited; deleted by "New chat". */
      tutor_messages: {
        /** citations: add_tutor_retrieval.sql. */
        Row: { id: number; user_id: string; material_id: string; role: "user" | "assistant"; content: string; citations: Json | null; created_at: string };
        /** id and created_at are the database's. user_id defaults to the signed-in user. */
        Insert: { user_id?: string; material_id: string; role: "user" | "assistant"; content: string; citations?: Json | null };
        Update: never;
        Relationships: [
          { foreignKeyName: "tutor_messages_material_id_fkey"; columns: ["material_id"]; isOneToOne: false; referencedRelation: "materials"; referencedColumns: ["id"] },
        ];
      };
      /** Long materials in pieces for the tutor (add_tutor_retrieval.sql): read like the material; written by the server only. */
      material_chunks: {
        Row: { id: number; material_id: string; file_id: string | null; chunk_index: number; page: number | null; page_end: number | null; content: string; embedding: string; created_at: string };
        Insert: { material_id: string; file_id?: string | null; chunk_index: number; page?: number | null; page_end?: number | null; content: string; embedding: string };
        Update: never;
        Relationships: [
          { foreignKeyName: "material_chunks_material_id_fkey"; columns: ["material_id"]; isOneToOne: false; referencedRelation: "materials"; referencedColumns: ["id"] },
        ];
      };
      material_index: {
        Row: { material_id: string; status: "pending" | "ready" | "failed"; source_hash: string | null; chunks: number; error: string | null; updated_at: string };
        Insert: never;
        Update: { status?: "pending" | "ready" | "failed"; source_hash?: string | null; chunks?: number; error?: string | null; updated_at?: string };
        Relationships: [
          { foreignKeyName: "material_index_material_id_fkey"; columns: ["material_id"]; isOneToOne: true; referencedRelation: "materials"; referencedColumns: ["id"] },
        ];
      };
      material_embeddings: {
        Row: { material_id: string; embedding: string; source_hash: string; updated_at: string };
        Insert: { material_id: string; embedding: string; source_hash: string; updated_at?: string };
        Update: { embedding?: string; source_hash?: string; updated_at?: string };
        Relationships: [
          { foreignKeyName: "material_embeddings_material_id_fkey"; columns: ["material_id"]; isOneToOne: true; referencedRelation: "materials"; referencedColumns: ["id"] },
        ];
      };
      embedding_usage: {
        Row: { day: string; texts: number };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      conversions: {
        Row: { id: string; user_id: string; created_at: string; kind: "convert" | "preview" };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      material_files: {
        Row: {
          id: string;
          material_id: string;
          file_name: string;
          file_type: string;
          file_path: string;
          size_bytes: number;
          extracted_text: string;
          sort_order: number;
          created_at: string;
          preview_pdf_path: string | null;
          preview_status: "pending" | "ready" | "failed" | null;
          preview_error: string | null;
          preview_updated_at: string | null;
        };
        Insert: {
          id?: string;
          material_id: string;
          file_name: string;
          file_type: string;
          file_path: string;
          size_bytes?: number;
          extracted_text?: string;
          sort_order?: number;
          created_at?: string;
        };
        Update: {
          file_name?: string;
          extracted_text?: string;
          sort_order?: number;
          /** Preview columns: only the server (service role) may write these. */
          preview_pdf_path?: string | null;
          preview_status?: "pending" | "ready" | "failed" | null;
          preview_error?: string | null;
          preview_updated_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "material_files_material_id_fkey";
            columns: ["material_id"];
            isOneToOne: false;
            referencedRelation: "materials";
            referencedColumns: ["id"];
          },
        ];
      };
      mind_maps: {
        Row: { material_id: string; user_id: string; data: Json; updated_at: string };
        Insert: { material_id: string; user_id: string; data: Json; updated_at?: string };
        Update: { data?: Json; updated_at?: string };
        Relationships: [];
      };
      /** Server-only settings (service role). */
      app_settings: {
        Row: { key: string; value: number | null };
        Insert: { key: string; value?: number | null };
        Update: { value?: number | null };
        Relationships: [];
      };
      ai_calls: {
        Row: { id: string; user_id: string; tool: string; created_at: string };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      ai_outputs: {
        Row: {
          material_id: string;
          tool: string;
          options_key: string;
          result: Json;
          provider: string;
          model: string;
          created_at: string;
        };
        Insert: {
          material_id: string;
          tool: string;
          options_key: string;
          result: Json;
          provider: string;
          model: string;
          created_at?: string;
        };
        Update: {
          result?: Json;
          provider?: string;
          model?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      library_folders: {
        Row: { id: string; owner_id: string; parent_id: string | null; name: string; created_at: string };
        /** owner_id is always the signed-in user (database default). */
        Insert: { name: string; parent_id?: string | null };
        Update: { name?: string; parent_id?: string | null };
        Relationships: [];
      };
      library_items: {
        Row: { id: string; owner_id: string; material_id: string; folder_id: string | null; created_at: string };
        Insert: { material_id: string; folder_id?: string | null };
        Update: { folder_id?: string | null };
        Relationships: [
          { foreignKeyName: "library_items_material_id_fkey"; columns: ["material_id"]; isOneToOne: false; referencedRelation: "materials"; referencedColumns: ["id"] },
        ];
      };
      reports: {
        Row: {
          id: string;
          material_id: string;
          reporter_id: string | null;
          reporter_ip_hash: string | null;
          reason: ReportReason;
          details: string;
          rights_holder_name: string | null;
          contact_email: string | null;
          original_work: string | null;
          status: ReportStatus;
          created_at: string;
          resolved_at: string | null;
          resolved_by: string | null;
          resolution_note: string | null;
        };
        Insert: {
          material_id: string;
          reporter_id?: string | null;
          reporter_ip_hash?: string | null;
          reason: ReportReason;
          details?: string;
          rights_holder_name?: string | null;
          contact_email?: string | null;
          original_work?: string | null;
          status?: ReportStatus;
        };
        Update: { status?: ReportStatus; resolved_at?: string | null; resolved_by?: string | null; resolution_note?: string | null };
        Relationships: [
          { foreignKeyName: "reports_material_id_fkey"; columns: ["material_id"]; isOneToOne: false; referencedRelation: "materials"; referencedColumns: ["id"] },
        ];
      };
      moderation_actions: {
        Row: {
          id: string;
          material_id: string | null;
          report_id: string | null;
          target_user: string | null;
          admin_id: string | null;
          action: ModerationAction;
          note: string;
          created_at: string;
        };
        Insert: {
          material_id?: string | null;
          report_id?: string | null;
          target_user?: string | null;
          admin_id?: string | null;
          action: ModerationAction;
          note?: string;
        };
        Update: never;
        Relationships: [];
      };
      appeals: {
        Row: {
          id: string;
          material_id: string;
          uploader_id: string;
          message: string;
          status: AppealStatus;
          created_at: string;
          resolved_at: string | null;
          resolved_by: string | null;
          resolution_note: string | null;
        };
        Insert: { material_id: string; uploader_id: string; message: string };
        Update: { status?: AppealStatus; resolved_at?: string | null; resolved_by?: string | null; resolution_note?: string | null };
        Relationships: [
          { foreignKeyName: "appeals_material_id_fkey"; columns: ["material_id"]; isOneToOne: false; referencedRelation: "materials"; referencedColumns: ["id"] },
        ];
      };
      materials: {
        Row: {
          id: string;
          title: string;
          course: string | null;
          sector: string;
          material_type: string;
          description: string;
          extracted_text: string;
          file_path: string;
          file_name: string;
          file_size: number;
          uploader_id: string;
          created_at: string;
          search: unknown;
          visibility: "public" | "private";
          moderation_status: ModerationStatus;
          moderation_reason: string | null;
          moderated_at: string | null;
          consent_at: string | null;
          /** The linked university's English name (kept in step by a trigger), or a name typed earlier. */
          university: string | null;
          university_id: string | null;
          /** Set: "course" shows the course ("CS201 · Data Structures"). Null: "course" is free text from before add_courses.sql, or empty. */
          course_id: string | null;
          professor_name: string | null;
          /** For matching spellings of the same professor (generated). */
          professor_key: string | null;
          academic_year: number | null;
          term: Term | null;
          language: MaterialLanguage | null;
          /** '|title|course|professor|description|' as keys, for Browse search (add_browse_search.sql, generated). */
          search_key: string | null;
        };
        Insert: {
          id?: string;
          title: string;
          course?: string | null;
          sector: string;
          material_type?: string;
          description?: string;
          extracted_text?: string;
          file_path: string;
          file_name: string;
          file_size?: number;
          uploader_id: string;
          visibility?: "public" | "private";
          created_at?: string;
          /** Set to the server's time by a trigger; required (not null) to upload. */
          consent_at?: string | null;
          university?: string | null;
          university_id?: string | null;
          course_id?: string | null;
          professor_name?: string | null;
          academic_year?: number | null;
          term?: Term | null;
          /** Null: detected from the text. */
          language?: MaterialLanguage | null;
        };
        Update: {
          title?: string;
          course?: string | null;
          sector?: string;
          material_type?: string;
          description?: string;
          visibility?: "public" | "private";
          extracted_text?: string;
          university?: string | null;
          university_id?: string | null;
          course_id?: string | null;
          professor_name?: string | null;
          academic_year?: number | null;
          term?: Term | null;
          language?: MaterialLanguage | null;
          /** Service role only. */
          moderation_status?: ModerationStatus;
          moderation_reason?: string | null;
          moderated_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "materials_uploader_id_fkey";
            columns: ["uploader_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          { foreignKeyName: "materials_course_id_fkey"; columns: ["course_id"]; isOneToOne: false; referencedRelation: "courses"; referencedColumns: ["id"] },
          { foreignKeyName: "materials_university_id_fkey"; columns: ["university_id"]; isOneToOne: false; referencedRelation: "universities"; referencedColumns: ["id"] },
        ];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      claim_conversion: { Args: { daily_limit?: number }; Returns: string | null };
      refund_conversion: { Args: { conversion_id: string }; Returns: undefined };
      claim_preview_conversion: { Args: Record<string, never>; Returns: string | null };
      is_admin: { Args: Record<string, never>; Returns: boolean };
      /** Service role only (add_settings_feedback.sql): records an account deletion attempt, returns this hour's count. */
      note_account_deletion_attempt: { Args: { p_user: string }; Returns: number };
      /** Service role only: removes one user's data in one transaction; returns counts per table. */
      delete_account_data: { Args: { p_user: string }; Returns: Record<string, number> };
      known_universities: { Args: { scope?: "public" | "mine" }; Returns: { name: string; materials: number }[] };
      search_universities: {
        Args: { p_query?: string; p_limit?: number };
        Returns: { id: string; name: string; name_ko: string | null; verified: boolean; materials: number }[];
      };
      search_courses: {
        Args: { p_university: string; p_query?: string; p_limit?: number };
        Returns: { id: string; university_id: string; code: string | null; name: string; name_ko: string | null; materials: number }[];
      };
      course_professors: { Args: { p_course: string }; Returns: { name: string; materials: number }[] };
      browse_suggestions: {
        Args: { p_query: string; p_university?: string | null; p_type?: string | null; p_except_mine?: boolean; p_limit?: number };
        Returns: { kind: string; id: string; label: string; detail: string | null; university_id: string | null; materials: number | null }[];
      };
      browse_courses: {
        Args: { p_university?: string | null; p_query?: string; p_except_mine?: boolean; p_limit?: number };
        Returns: { id: string; university_id: string; university: string; code: string | null; name: string; name_ko: string | null; materials: number }[];
      };
      browse_professors: {
        Args: { p_university?: string | null; p_course?: string | null; p_query?: string; p_except_mine?: boolean; p_limit?: number };
        Returns: { name: string; materials: number }[];
      };
      related_courses: {
        Args: { p_course: string; p_except_mine?: boolean; p_limit?: number };
        Returns: { id: string; university_id: string; university: string; label: string; materials: number }[];
      };
      can_upload: { Args: Record<string, never>; Returns: boolean };
      /** Service role only (add_activity_heatmap.sql): count one thing done on the user's own date. */
      record_activity: { Args: { p_user: string; p_day: string; p_kind: "view" | "generate" | "tutor" | "upload" | "save" }; Returns: undefined };
      my_account_status: {
        Args: Record<string, never>;
        Returns: { is_admin: boolean; uploads_blocked: boolean; upload_strikes: number }[];
      };
      claim_ai_call: { Args: { p_tool: string }; Returns: string | null };
      uploads_left_today: { Args: Record<string, never>; Returns: number };
      purge_old_ai_calls: { Args: Record<string, never>; Returns: number };
      /** Service role only (add_tutor_retrieval.sql): start (or take over) processing a material. */
      claim_material_index: { Args: { p_material_id: string; p_source_hash: string; p_retry_failed?: boolean }; Returns: boolean };
      /** Service role only: count embeddings against the site-wide daily cap. */
      claim_embeddings: { Args: { p_count: number }; Returns: boolean };
      /** Runs with the caller's rights: public, active materials closest in meaning to a search. */
      search_materials_semantic: {
        Args: {
          p_query_embedding: string;
          p_match_count?: number;
          p_university?: string | null;
          p_course?: string | null;
          p_professor?: string | null;
          p_year?: number | null;
          p_term?: string | null;
          p_type?: string | null;
          p_language?: string | null;
          p_sector?: string | null;
          p_role?: string | null;
          p_since?: string | null;
          p_except_mine?: boolean;
        };
        Returns: { material_id: string; similarity: number }[];
      };
      /** Runs with the caller's rights: only chunks of materials they can read. */
      match_material_chunks: {
        Args: { p_material_id: string; p_query_embedding: string; p_query_text: string; p_match_count?: number };
        Returns: { id: number; chunk_index: number; file_id: string | null; page: number | null; page_end: number | null; content: string; score: number }[];
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
