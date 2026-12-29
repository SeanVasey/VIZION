// Generated from the live `vizion` Supabase project schema.
// Regenerate with the Supabase CLI/MCP after migrations:
//   supabase gen types typescript --project-id <ref> > src/lib/supabase/database.types.ts
// Do not edit by hand.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "14.5";
  };
  public: {
    Tables: {
      media_assets: {
        Row: {
          id: string;
          user_id: string;
          prompt_ver_id: string | null;
          storage_path: string;
          kind: Database["public"]["Enums"]["media_kind"];
          size_bytes: number;
          extracted: Json | null;
          created_at: string;
          original_name: string | null;
          mime_type: string | null;
          role: string | null;
          status: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          prompt_ver_id?: string | null;
          storage_path: string;
          kind: Database["public"]["Enums"]["media_kind"];
          size_bytes?: number;
          extracted?: Json | null;
          created_at?: string;
          original_name?: string | null;
          mime_type?: string | null;
          role?: string | null;
          status?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          prompt_ver_id?: string | null;
          storage_path?: string;
          kind?: Database["public"]["Enums"]["media_kind"];
          size_bytes?: number;
          extracted?: Json | null;
          created_at?: string;
          original_name?: string | null;
          mime_type?: string | null;
          role?: string | null;
          status?: string;
        };
        Relationships: [];
      };
      prompts: {
        Row: {
          id: string;
          user_id: string;
          title: string;
          current_ver: string | null;
          target_model: Database["public"]["Enums"]["model_target"];
          tags: string[];
          created_at: string;
          updated_at: string;
          favorite: boolean;
          archived_at: string | null;
          deleted_at: string | null;
          preview: string | null;
          current_mode: Database["public"]["Enums"]["enhance_mode"] | null;
          collection_id: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          title: string;
          current_ver?: string | null;
          target_model: Database["public"]["Enums"]["model_target"];
          tags?: string[];
          created_at?: string;
          updated_at?: string;
          favorite?: boolean;
          archived_at?: string | null;
          deleted_at?: string | null;
          preview?: string | null;
          current_mode?: Database["public"]["Enums"]["enhance_mode"] | null;
          collection_id?: string | null;
        };
        Update: {
          id?: string;
          user_id?: string;
          title?: string;
          current_ver?: string | null;
          target_model?: Database["public"]["Enums"]["model_target"];
          tags?: string[];
          created_at?: string;
          updated_at?: string;
          favorite?: boolean;
          archived_at?: string | null;
          deleted_at?: string | null;
          preview?: string | null;
          current_mode?: Database["public"]["Enums"]["enhance_mode"] | null;
          collection_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "prompts_collection_id_fkey";
            columns: ["collection_id"];
            isOneToOne: false;
            referencedRelation: "collections";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "prompts_current_ver_fkey";
            columns: ["current_ver"];
            isOneToOne: false;
            referencedRelation: "prompt_versions";
            referencedColumns: ["id"];
          },
        ];
      };
      app_settings: {
        Row: {
          id: number;
          owner_user_id: string | null;
          open_access: boolean;
          dev_accent_strength: number;
          updated_at: string;
        };
        Insert: {
          id?: number;
          owner_user_id?: string | null;
          open_access?: boolean;
          dev_accent_strength?: number;
          updated_at?: string;
        };
        Update: {
          id?: number;
          owner_user_id?: string | null;
          open_access?: boolean;
          dev_accent_strength?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      collections: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          name?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      drafts: {
        Row: {
          id: string;
          user_id: string;
          body: string;
          title: string;
          target_model: Database["public"]["Enums"]["model_target"];
          mode: Database["public"]["Enums"]["enhance_mode"];
          /** `null` = Auto, matching a null `thinkingLevel` in the UI store. Text,
           *  not an enum — THINKING_LEVELS has no database enum. */
          thinking_level: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          body: string;
          title: string;
          target_model: Database["public"]["Enums"]["model_target"];
          mode: Database["public"]["Enums"]["enhance_mode"];
          thinking_level?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          body?: string;
          title?: string;
          target_model?: Database["public"]["Enums"]["model_target"];
          mode?: Database["public"]["Enums"]["enhance_mode"];
          thinking_level?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      prompt_versions: {
        Row: {
          id: string;
          prompt_id: string;
          parent_ver: string | null;
          input_text: string;
          output_text: string;
          rationale: string | null;
          mode: Database["public"]["Enums"]["enhance_mode"];
          model_used: string;
          token_in: number;
          token_out: number;
          created_at: string;
          content_hash: string | null;
        };
        Insert: {
          id?: string;
          prompt_id: string;
          parent_ver?: string | null;
          input_text: string;
          output_text: string;
          rationale?: string | null;
          mode: Database["public"]["Enums"]["enhance_mode"];
          model_used: string;
          token_in?: number;
          token_out?: number;
          created_at?: string;
          content_hash?: string | null;
        };
        Update: {
          id?: string;
          prompt_id?: string;
          parent_ver?: string | null;
          input_text?: string;
          output_text?: string;
          rationale?: string | null;
          mode?: Database["public"]["Enums"]["enhance_mode"];
          model_used?: string;
          token_in?: number;
          token_out?: number;
          created_at?: string;
          content_hash?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "prompt_versions_parent_ver_fkey";
            columns: ["parent_ver"];
            isOneToOne: false;
            referencedRelation: "prompt_versions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "prompt_versions_prompt_id_fkey";
            columns: ["prompt_id"];
            isOneToOne: false;
            referencedRelation: "prompts";
            referencedColumns: ["id"];
          },
        ];
      };
      activity_events: {
        Row: {
          id: string;
          user_id: string;
          prompt_id: string | null;
          type: Database["public"]["Enums"]["activity_type"];
          meta: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          prompt_id?: string | null;
          type: Database["public"]["Enums"]["activity_type"];
          meta?: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          prompt_id?: string | null;
          type?: Database["public"]["Enums"]["activity_type"];
          meta?: Json;
          created_at?: string;
        };
        Relationships: [];
      };
      usage_events: {
        Row: {
          id: string;
          user_id: string;
          target: Database["public"]["Enums"]["model_target"];
          mode: string;
          model_used: string;
          token_in: number;
          token_out: number;
          cost_usd: number;
          estimated: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          target: Database["public"]["Enums"]["model_target"];
          mode: string;
          model_used: string;
          token_in?: number;
          token_out?: number;
          cost_usd?: number;
          estimated?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          target?: Database["public"]["Enums"]["model_target"];
          mode?: string;
          model_used?: string;
          token_in?: number;
          token_out?: number;
          cost_usd?: number;
          estimated?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      usage_reservations: {
        Row: {
          id: string;
          user_id: string;
          reserved_usd: number;
          status: string;
          created_at: string;
          settled_at: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          reserved_usd: number;
          status?: string;
          created_at?: string;
          settled_at?: string | null;
        };
        Update: {
          id?: string;
          user_id?: string;
          reserved_usd?: number;
          status?: string;
          created_at?: string;
          settled_at?: string | null;
        };
        Relationships: [];
      };
      oauth_identities: {
        Row: {
          id: string;
          linked_at: string;
          provider: Database["public"]["Enums"]["oauth_provider"];
          provider_uid: string;
          raw_profile: Json | null;
          user_id: string;
        };
        Insert: {
          id?: string;
          linked_at?: string;
          provider: Database["public"]["Enums"]["oauth_provider"];
          provider_uid: string;
          raw_profile?: Json | null;
          user_id: string;
        };
        Update: {
          id?: string;
          linked_at?: string;
          provider?: Database["public"]["Enums"]["oauth_provider"];
          provider_uid?: string;
          raw_profile?: Json | null;
          user_id?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          auth_method: Database["public"]["Enums"]["auth_method"] | null;
          avatar_url: string | null;
          created_at: string;
          default_model: Database["public"]["Enums"]["model_target"] | null;
          display_name: string | null;
          email: string | null;
          full_name: string | null;
          password_set: boolean;
          theme: Database["public"]["Enums"]["theme"];
          updated_at: string;
          user_id: string;
        };
        Insert: {
          auth_method?: Database["public"]["Enums"]["auth_method"] | null;
          avatar_url?: string | null;
          created_at?: string;
          default_model?: Database["public"]["Enums"]["model_target"] | null;
          display_name?: string | null;
          email?: string | null;
          full_name?: string | null;
          password_set?: boolean;
          theme?: Database["public"]["Enums"]["theme"];
          updated_at?: string;
          user_id: string;
        };
        Update: {
          auth_method?: Database["public"]["Enums"]["auth_method"] | null;
          avatar_url?: string | null;
          created_at?: string;
          default_model?: Database["public"]["Enums"]["model_target"] | null;
          display_name?: string | null;
          email?: string | null;
          full_name?: string | null;
          password_set?: boolean;
          theme?: Database["public"]["Enums"]["theme"];
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      claim_app_ownership: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      update_app_settings: {
        Args: {
          p_open_access?: boolean | null;
          p_dev_accent_strength?: number | null;
        };
        Returns: undefined;
      };
      library_add_version: {
        Args: {
          p_prompt_id: string;
          p_input: string;
          p_output: string;
          p_rationale: string | null;
          p_mode: Database["public"]["Enums"]["enhance_mode"];
          p_model_used: string;
          p_token_in: number;
          p_token_out: number;
          p_content_hash: string;
        };
        Returns: string;
      };
      library_save_prompt: {
        Args: {
          p_title: string;
          p_target: Database["public"]["Enums"]["model_target"];
          p_tags: string[];
          p_input: string;
          p_output: string;
          p_rationale: string | null;
          p_mode: Database["public"]["Enums"]["enhance_mode"];
          p_model_used: string;
          p_token_in: number;
          p_token_out: number;
          p_content_hash: string;
        };
        Returns: string;
      };
      media_reserve: {
        Args: {
          p_kind: Database["public"]["Enums"]["media_kind"];
          p_size_bytes: number;
          p_original_name: string;
          p_mime_type: string;
          p_ext: string;
          p_role?: string;
        };
        Returns: { id: string; storage_path: string }[];
      };
      spend_release: {
        Args: { p_reservation_id: string };
        Returns: undefined;
      };
      spend_reserve: {
        Args: { p_cap: number; p_rate_limit: number; p_rate_seconds: number };
        Returns: {
          reservation_id: string;
          today_cost: number;
          reserved_usd: number;
        }[];
      };
      media_commit: {
        Args: { p_id: string };
        Returns: number;
      };
      spend_settle: {
        Args: {
          p_reservation_id: string;
          p_target: Database["public"]["Enums"]["model_target"];
          p_mode: string;
          p_model_used: string;
          p_token_in: number;
          p_token_out: number;
          p_cost_usd: number;
          p_estimated?: boolean;
        };
        Returns: undefined;
      };
      record_usage: {
        Args: {
          p_target: Database["public"]["Enums"]["model_target"];
          p_mode: string;
          p_model_used: string;
          p_token_in: number;
          p_token_out: number;
          p_cost_usd: number;
        };
        Returns: undefined;
      };
      usage_window: {
        Args: { p_rate_seconds: number };
        Returns: { recent_count: number; today_cost: number }[];
      };
    };
    Enums: {
      activity_type:
        | "created"
        | "enhanced"
        | "saved"
        | "shared"
        | "restored"
        | "profile_updated";
      auth_method: "magic_link" | "github" | "google";
      enhance_mode: "clarify" | "polish" | "expand" | "condense" | "reformat" | "target";
      media_kind: "image" | "video" | "audio";
      model_target:
        | "opus_5_6"
        | "opus_5_5"
        | "sonnet_5_6"
        | "sonnet_5_5"
        | "haiku_5_5"
        | "gpt_6_2_sol"
        | "gpt_6_3_astra"
        | "gpt_6_2_astra"
        | "fable_5_2"
        | "deepseek_v4"
        | "gemini_4_carbon"
        | "gemini_4_neon"
        | "gemini_helium"
        | "gemini_4_hydrogen"
        | "muse_wonder_1_0"
        | "muse_spark_1_3"
        | "minimax_m4"
        | "minimax_m3_1_flash"
        | "mistral_large_4"
        | "mistral_5_flash"
        | "mistral_5_nano"
        | "kimi_k3_1_pro"
        | "kimi_k3_2_flash"
        | "hydra_1_flash"
        | "sonar"
        | "sonar_pro"
        | "qwen4_max"
        | "grok_4_7"
        | "glm_5_4"
        | "glm_5_3"
        | "gpt_6_luna"
        | "gpt_6_1_terra";
      oauth_provider: "github" | "google";
      theme: "dark" | "light" | "system";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DefaultSchema = Database["public"];

export type Tables<T extends keyof DefaultSchema["Tables"]> =
  DefaultSchema["Tables"][T]["Row"];
export type TablesInsert<T extends keyof DefaultSchema["Tables"]> =
  DefaultSchema["Tables"][T]["Insert"];
export type TablesUpdate<T extends keyof DefaultSchema["Tables"]> =
  DefaultSchema["Tables"][T]["Update"];
export type Enums<T extends keyof DefaultSchema["Enums"]> = DefaultSchema["Enums"][T];

export type Profile = Tables<"profiles">;
export type OAuthIdentity = Tables<"oauth_identities">;
export type Prompt = Tables<"prompts">;
export type PromptVersion = Tables<"prompt_versions">;
export type ActivityEvent = Tables<"activity_events">;
export type MediaAsset = Tables<"media_assets">;
export type Collection = Tables<"collections">;
