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

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          full_name: string;
          role: UserRole;
          university: string | null;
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
          created_at?: string;
        };
        Update: {
          full_name?: string;
          role?: UserRole;
          university?: string | null;
          /** Service role only. */
          is_admin?: boolean;
          upload_strikes?: number;
          uploads_blocked?: boolean;
          needs_review?: boolean;
          reports_ignored?: boolean;
        };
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
          /** The material's university (filled from the uploader's profile when left empty). */
          university: string | null;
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
        ];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      claim_conversion: { Args: { daily_limit?: number }; Returns: string | null };
      refund_conversion: { Args: { conversion_id: string }; Returns: undefined };
      claim_preview_conversion: { Args: Record<string, never>; Returns: string | null };
      is_admin: { Args: Record<string, never>; Returns: boolean };
      known_universities: { Args: { scope?: "public" | "mine" }; Returns: { name: string; materials: number }[] };
      can_upload: { Args: Record<string, never>; Returns: boolean };
      my_account_status: {
        Args: Record<string, never>;
        Returns: { is_admin: boolean; uploads_blocked: boolean; upload_strikes: number }[];
      };
      claim_ai_call: { Args: { p_tool: string }; Returns: string | null };
      uploads_left_today: { Args: Record<string, never>; Returns: number };
      purge_old_ai_calls: { Args: Record<string, never>; Returns: number };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
