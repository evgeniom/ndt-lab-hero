export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      account_links: {
        Row: {
          created_at: string
          created_by: string
          email: string
          expires_at: string
          id: string
          kind: string
          lab_id: string
          name: string
          position: string
          revoked_at: string | null
          role: Database["public"]["Enums"]["app_role"] | null
          token_hash: string
          used_at: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          email?: string
          expires_at: string
          id?: string
          kind: string
          lab_id: string
          name?: string
          position?: string
          revoked_at?: string | null
          role?: Database["public"]["Enums"]["app_role"] | null
          token_hash: string
          used_at?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          email?: string
          expires_at?: string
          id?: string
          kind?: string
          lab_id?: string
          name?: string
          position?: string
          revoked_at?: string | null
          role?: Database["public"]["Enums"]["app_role"] | null
          token_hash?: string
          used_at?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "account_links_lab_id_fkey"
            columns: ["lab_id"]
            isOneToOne: false
            referencedRelation: "labs"
            referencedColumns: ["id"]
          },
        ]
      }
      account_recovery: {
        Row: {
          code_hash: string
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          code_hash: string
          created_at?: string
          user_id: string
        }
        Update: {
          code_hash?: string
          created_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "account_recovery_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      app_settings: {
        Row: {
          data: NonNullable<Json>
          id: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          data?: NonNullable<Json>
          id?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          data?: NonNullable<Json>
          id?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      lab_data: {
        Row: {
          items: NonNullable<Json>
          kind: string
          lab_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          items?: NonNullable<Json>
          kind: string
          lab_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          items?: NonNullable<Json>
          kind?: string
          lab_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lab_data_lab_id_fkey"
            columns: ["lab_id"]
            isOneToOne: false
            referencedRelation: "labs"
            referencedColumns: ["id"]
          },
        ]
      }
      lab_requests: {
        Row: {
          accreditation_number: string
          created_at: string
          email: string
          head_name: string
          id: string
          kind: string
          lab_name: string
          login: string
          org_name: string
          parent_org: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          accreditation_number?: string
          created_at?: string
          email: string
          head_name: string
          id?: string
          kind: string
          lab_name: string
          login: string
          org_name: string
          parent_org?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          user_id?: string | null
        }
        Update: {
          accreditation_number?: string
          created_at?: string
          email?: string
          head_name?: string
          id?: string
          kind?: string
          lab_name?: string
          login?: string
          org_name?: string
          parent_org?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          user_id?: string | null
        }
        Relationships: []
      }
      lab_settings: {
        Row: {
          data: NonNullable<Json>
          lab_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          data?: NonNullable<Json>
          lab_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          data?: NonNullable<Json>
          lab_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lab_settings_lab_id_fkey"
            columns: ["lab_id"]
            isOneToOne: true
            referencedRelation: "labs"
            referencedColumns: ["id"]
          },
        ]
      }
      labs: {
        Row: {
          accreditation_number: string
          created_at: string
          head_name: string
          id: string
          is_demo: boolean
          kind: string
          lab_name: string
          org_name: string
          parent_org: string
        }
        ComputedFields: never
        Insert: {
          accreditation_number?: string
          created_at?: string
          head_name: string
          id?: string
          is_demo?: boolean
          kind?: string
          lab_name: string
          org_name: string
          parent_org?: string
        }
        Update: {
          accreditation_number?: string
          created_at?: string
          head_name?: string
          id?: string
          is_demo?: boolean
          kind?: string
          lab_name?: string
          org_name?: string
          parent_org?: string
        }
        Relationships: []
      }
      news_posts: {
        Row: {
          created_by: string | null
          id: string
          published_at: string
          source: string
          summary: string
          title: string
          url: string
        }
        ComputedFields: never
        Insert: {
          created_by?: string | null
          id?: string
          published_at?: string
          source?: string
          summary?: string
          title: string
          url?: string
        }
        Update: {
          created_by?: string | null
          id?: string
          published_at?: string
          source?: string
          summary?: string
          title?: string
          url?: string
        }
        Relationships: []
      }
      portal_admins: {
        Row: {
          user_id: string
        }
        ComputedFields: never
        Insert: {
          user_id: string
        }
        Update: {
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          disabled_at: string | null
          disabled_by: string | null
          id: string
          initials: string
          lab_id: string | null
          last_seen_at: string | null
          last_sign_in_at: string | null
          login: string
          name: string
          position: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          disabled_at?: string | null
          disabled_by?: string | null
          id: string
          initials?: string
          lab_id?: string | null
          last_seen_at?: string | null
          last_sign_in_at?: string | null
          login: string
          name: string
          position?: string
        }
        Update: {
          created_at?: string
          disabled_at?: string | null
          disabled_by?: string | null
          id?: string
          initials?: string
          lab_id?: string | null
          last_seen_at?: string | null
          last_sign_in_at?: string | null
          login?: string
          name?: string
          position?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_lab_id_fkey"
            columns: ["lab_id"]
            isOneToOne: false
            referencedRelation: "labs"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          lab_id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          lab_id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          lab_id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_roles_user_lab_fkey"
            columns: ["user_id", "lab_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id", "lab_id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      can_write_lab_data: {
        Args: { _kind: string; _lab_id: string; _user_id: string }
        Returns: boolean
      }
      claim_account_link: {
        Args: { _kind: string; _token_hash: string }
        Returns: {
          created_at: string
          created_by: string
          email: string
          expires_at: string
          id: string
          kind: string
          lab_id: string
          name: string
          position: string
          revoked_at: string | null
          role: Database["public"]["Enums"]["app_role"] | null
          token_hash: string
          used_at: string | null
          user_id: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "account_links"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      create_account_link: {
        Args: {
          _email?: string
          _kind: string
          _name?: string
          _position?: string
          _role?: Database["public"]["Enums"]["app_role"]
          _token_hash: string
          _user_id?: string
        }
        Returns: string
      }
      has_lab_role: {
        Args: {
          _lab_id: string
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_portal_admin: { Args: { _user_id: string }; Returns: boolean }
      revoke_account_link: { Args: { _id: string }; Returns: undefined }
      session_is_live: { Args: Record<PropertyKey, never>; Returns: boolean }
      set_member_disabled: {
        Args: { _disabled: boolean; _user_id: string }
        Returns: undefined
      }
      transfer_user_lab: {
        Args: { _lab_id: string; _user_id: string }
        Returns: undefined
      }
      user_lab_id: { Args: { _user_id: string }; Returns: string }
    }
    Enums: {
      app_role: "head" | "specialist" | "auditor"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["head", "specialist", "auditor"],
    },
  },
} as const
