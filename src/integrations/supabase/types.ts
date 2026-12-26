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
      audit_log: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          entity_id: string
          entity_type: string
          id: string
          lab_id: string
          new_values: Json | null
          old_values: Json | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          entity_id: string
          entity_type: string
          id?: string
          lab_id: string
          new_values?: Json | null
          old_values?: Json | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          entity_id?: string
          entity_type?: string
          id?: string
          lab_id?: string
          new_values?: Json | null
          old_values?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_lab_id_fkey"
            columns: ["lab_id"]
            isOneToOne: false
            referencedRelation: "labs"
            referencedColumns: ["id"]
          },
        ]
      }
      calibrations: {
        Row: {
          calibrated_on: string
          calibration_type: string
          certificate_number: string
          created_at: string
          created_by: string | null
          deleted_at: string | null
          equipment_id: string
          id: string
          lab_id: string
          legacy_id: string | null
          next_due_on: string | null
          organization: string
          result: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          calibrated_on: string
          calibration_type?: string
          certificate_number?: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          equipment_id: string
          id?: string
          lab_id: string
          legacy_id?: string | null
          next_due_on?: string | null
          organization?: string
          result?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          calibrated_on?: string
          calibration_type?: string
          certificate_number?: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          equipment_id?: string
          id?: string
          lab_id?: string
          legacy_id?: string | null
          next_due_on?: string | null
          organization?: string
          result?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "calibrations_equipment_same_lab"
            columns: ["equipment_id", "lab_id"]
            isOneToOne: false
            referencedRelation: "equipment"
            referencedColumns: ["id", "lab_id"]
          },
          {
            foreignKeyName: "calibrations_lab_id_fkey"
            columns: ["lab_id"]
            isOneToOne: false
            referencedRelation: "labs"
            referencedColumns: ["id"]
          },
        ]
      }
      certificates: {
        Row: {
          certificate_number: string
          certification_body: string
          created_at: string
          created_by: string | null
          deleted_at: string | null
          expires_on: string
          id: string
          issued_on: string
          lab_id: string
          level: number
          method: string
          personnel_id: string
          sector: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          certificate_number: string
          certification_body?: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          expires_on: string
          id?: string
          issued_on: string
          lab_id: string
          level: number
          method: string
          personnel_id: string
          sector?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          certificate_number?: string
          certification_body?: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          expires_on?: string
          id?: string
          issued_on?: string
          lab_id?: string
          level?: number
          method?: string
          personnel_id?: string
          sector?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "certificates_lab_id_fkey"
            columns: ["lab_id"]
            isOneToOne: false
            referencedRelation: "labs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "certificates_personnel_same_lab"
            columns: ["personnel_id", "lab_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id", "lab_id"]
          },
        ]
      }
      client_errors: {
        Row: {
          created_at: string
          id: string
          lab_id: string | null
          message: string
          source: string
          stack: string
          url: string
          user_agent: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          lab_id?: string | null
          message: string
          source: string
          stack?: string
          url?: string
          user_agent?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          lab_id?: string | null
          message?: string
          source?: string
          stack?: string
          url?: string
          user_agent?: string
          user_id?: string | null
        }
        Relationships: []
      }
      data_deletion_log: {
        Row: {
          completed_at: string | null
          counts: NonNullable<Json>
          entity_id: string | null
          id: string
          kind: string
          lab_id: string
          pending_account_ids: string[]
          requested_as: string
          requested_at: string
          requested_by: string | null
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          counts?: NonNullable<Json>
          entity_id?: string | null
          id?: string
          kind: string
          lab_id: string
          pending_account_ids?: string[]
          requested_as: string
          requested_at?: string
          requested_by?: string | null
        }
        Update: {
          completed_at?: string | null
          counts?: NonNullable<Json>
          entity_id?: string | null
          id?: string
          kind?: string
          lab_id?: string
          pending_account_ids?: string[]
          requested_as?: string
          requested_at?: string
          requested_by?: string | null
        }
        Relationships: []
      }
      equipment: {
        Row: {
          created_at: string
          created_by: string | null
          deleted_at: string | null
          details: NonNullable<Json>
          equipment_type: string
          id: string
          inventory_number: string
          lab_id: string
          legacy_id: string | null
          location: string
          method: string | null
          model: string
          name: string
          responsible_personnel_id: string | null
          serial_number: string
          status: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          details?: NonNullable<Json>
          equipment_type?: string
          id?: string
          inventory_number?: string
          lab_id: string
          legacy_id?: string | null
          location?: string
          method?: string | null
          model?: string
          name: string
          responsible_personnel_id?: string | null
          serial_number?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          details?: NonNullable<Json>
          equipment_type?: string
          id?: string
          inventory_number?: string
          lab_id?: string
          legacy_id?: string | null
          location?: string
          method?: string | null
          model?: string
          name?: string
          responsible_personnel_id?: string | null
          serial_number?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "equipment_lab_id_fkey"
            columns: ["lab_id"]
            isOneToOne: false
            referencedRelation: "labs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "equipment_responsible_same_lab"
            columns: ["responsible_personnel_id", "lab_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id", "lab_id"]
          },
        ]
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
      personnel: {
        Row: {
          created_at: string
          created_by: string | null
          deleted_at: string | null
          full_name: string
          id: string
          lab_id: string
          position: string
          updated_at: string
          updated_by: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          full_name: string
          id?: string
          lab_id: string
          position?: string
          updated_at?: string
          updated_by?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          full_name?: string
          id?: string
          lab_id?: string
          position?: string
          updated_at?: string
          updated_by?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "personnel_lab_id_fkey"
            columns: ["lab_id"]
            isOneToOne: false
            referencedRelation: "labs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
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
      protocols: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          approved_by_name: string | null
          content: NonNullable<Json>
          correction_reason: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          id: string
          lab_id: string
          legacy_id: string | null
          previous_version_id: string | null
          protocol_number: string
          status: string
          test_id: string
          updated_at: string
          updated_by: string | null
          version: number
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          approved_by_name?: string | null
          content?: NonNullable<Json>
          correction_reason?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          id?: string
          lab_id: string
          legacy_id?: string | null
          previous_version_id?: string | null
          protocol_number: string
          status?: string
          test_id: string
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          approved_by_name?: string | null
          content?: NonNullable<Json>
          correction_reason?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          id?: string
          lab_id?: string
          legacy_id?: string | null
          previous_version_id?: string | null
          protocol_number?: string
          status?: string
          test_id?: string
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "protocols_lab_id_fkey"
            columns: ["lab_id"]
            isOneToOne: false
            referencedRelation: "labs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "protocols_previous_same_lab"
            columns: ["previous_version_id", "lab_id"]
            isOneToOne: false
            referencedRelation: "protocols"
            referencedColumns: ["id", "lab_id"]
          },
          {
            foreignKeyName: "protocols_test_same_lab"
            columns: ["test_id", "lab_id"]
            isOneToOne: false
            referencedRelation: "tests"
            referencedColumns: ["id", "lab_id"]
          },
        ]
      }
      reminders: {
        Row: {
          calibration_id: string | null
          certificate_id: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          due_on: string | null
          id: string
          kind: string
          lab_id: string
          read_at: string | null
          read_by: string | null
          remind_on: string
          responsible_user_id: string | null
          shown_at: string | null
          status: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          calibration_id?: string | null
          certificate_id?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          due_on?: string | null
          id?: string
          kind: string
          lab_id: string
          read_at?: string | null
          read_by?: string | null
          remind_on: string
          responsible_user_id?: string | null
          shown_at?: string | null
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          calibration_id?: string | null
          certificate_id?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          due_on?: string | null
          id?: string
          kind?: string
          lab_id?: string
          read_at?: string | null
          read_by?: string | null
          remind_on?: string
          responsible_user_id?: string | null
          shown_at?: string | null
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reminders_calibration_same_lab"
            columns: ["calibration_id", "lab_id"]
            isOneToOne: false
            referencedRelation: "calibrations"
            referencedColumns: ["id", "lab_id"]
          },
          {
            foreignKeyName: "reminders_certificate_same_lab"
            columns: ["certificate_id", "lab_id"]
            isOneToOne: false
            referencedRelation: "certificates"
            referencedColumns: ["id", "lab_id"]
          },
          {
            foreignKeyName: "reminders_lab_id_fkey"
            columns: ["lab_id"]
            isOneToOne: false
            referencedRelation: "labs"
            referencedColumns: ["id"]
          },
        ]
      }
      tests: {
        Row: {
          created_at: string
          created_by: string | null
          deleted_at: string | null
          details: NonNullable<Json>
          equipment_id: string | null
          id: string
          lab_id: string
          legacy_id: string | null
          method: string
          object: string
          personnel_id: string | null
          result: string | null
          status: string
          tested_on: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          details?: NonNullable<Json>
          equipment_id?: string | null
          id?: string
          lab_id: string
          legacy_id?: string | null
          method: string
          object: string
          personnel_id?: string | null
          result?: string | null
          status?: string
          tested_on: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          details?: NonNullable<Json>
          equipment_id?: string | null
          id?: string
          lab_id?: string
          legacy_id?: string | null
          method?: string
          object?: string
          personnel_id?: string | null
          result?: string | null
          status?: string
          tested_on?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tests_equipment_same_lab"
            columns: ["equipment_id", "lab_id"]
            isOneToOne: false
            referencedRelation: "equipment"
            referencedColumns: ["id", "lab_id"]
          },
          {
            foreignKeyName: "tests_lab_id_fkey"
            columns: ["lab_id"]
            isOneToOne: false
            referencedRelation: "labs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tests_personnel_same_lab"
            columns: ["personnel_id", "lab_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id", "lab_id"]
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
      waitlist_requests: {
        Row: {
          consent_at: string
          country: string
          created_at: string
          email: string
          email_key: string
          id: string
          kind: string
          message: string
          name: string
          organisation: string
          status: string
          team_size: string
        }
        ComputedFields: never
        Insert: {
          consent_at?: string
          country?: string
          created_at?: string
          email: string
          email_key: string
          id?: string
          kind: string
          message?: string
          name: string
          organisation: string
          status?: string
          team_size?: string
        }
        Update: {
          consent_at?: string
          country?: string
          created_at?: string
          email?: string
          email_key?: string
          id?: string
          kind?: string
          message?: string
          name?: string
          organisation?: string
          status?: string
          team_size?: string
        }
        Relationships: []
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
      delete_lab: { Args: { _confirm: string; _lab_id: string }; Returns: Json }
      erase_personal_data: {
        Args: { _confirm: string; _personnel_id: string }
        Returns: Json
      }
      export_lab_archive: { Args: { _lab_id?: string }; Returns: Json }
      generate_reminders: { Args: { _lab: string }; Returns: number }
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
      health_ping: { Args: Record<PropertyKey, never>; Returns: string }
      import_equipment: { Args: { _rows: Json }; Returns: number }
      import_lab_data: { Args: { _lab_id: string }; Returns: Json }
      import_personnel: { Args: { _rows: Json }; Returns: Json }
      is_portal_admin: { Args: { _user_id: string }; Returns: boolean }
      log_client_error: {
        Args: {
          _message: string
          _source: string
          _stack: string
          _url: string
          _user_agent: string
        }
        Returns: undefined
      }
      log_export: {
        Args: { _count: number; _entity_type: string }
        Returns: undefined
      }
      mark_reminders: {
        Args: { _ids: string[]; _read: boolean }
        Returns: number
      }
      member_lab_id: { Args: Record<PropertyKey, never>; Returns: string }
      refresh_reminders: { Args: Record<PropertyKey, never>; Returns: number }
      reset_demo_lab: { Args: { _lab_id?: string }; Returns: undefined }
      restore_in_progress: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      restore_lab_archive: {
        Args: { _archive: Json; _lab_id: string }
        Returns: Json
      }
      revoke_account_link: { Args: { _id: string }; Returns: undefined }
      seed_demo_lab: { Args: { _lab: string }; Returns: undefined }
      session_is_live: { Args: Record<PropertyKey, never>; Returns: boolean }
      set_member_disabled: {
        Args: { _disabled: boolean; _user_id: string }
        Returns: undefined
      }
      submit_waitlist_request: {
        Args: {
          _consent: boolean
          _country: string
          _email: string
          _kind: string
          _message: string
          _name: string
          _organisation: string
          _team_size: string
        }
        Returns: string
      }
      transfer_user_lab: {
        Args: { _lab_id: string; _user_id: string }
        Returns: undefined
      }
      user_lab_id: { Args: { _user_id: string }; Returns: string }
      writer_lab_id: { Args: Record<PropertyKey, never>; Returns: string }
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
