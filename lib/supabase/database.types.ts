// Hand-written to match supabase/schema.sql. If the schema grows, regenerate with
// `npx supabase gen types typescript --project-id <id>` and replace this file.

export type UserRole = "student" | "professor";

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
        };
        Update: {
          title?: string;
          course?: string | null;
          sector?: string;
          material_type?: string;
          description?: string;
          visibility?: "public" | "private";
          extracted_text?: string;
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
      claim_ai_call: { Args: { p_tool: string }; Returns: string | null };
      uploads_left_today: { Args: Record<string, never>; Returns: number };
      purge_old_ai_calls: { Args: Record<string, never>; Returns: number };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
