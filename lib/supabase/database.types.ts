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
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      backup_log: {
        Row: {
          created_at: string
          created_by: string
          id: string
        }
        Insert: {
          created_at?: string
          created_by?: string
          id?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
        }
        Relationships: []
      }
      booking: {
        Row: {
          cancelled_at: string | null
          check_in: string
          check_out: string
          created_at: string
          currency: string
          guest_name: string | null
          guests: number
          id: string
          name_removed_at: string | null
          payout_cents: number
          property_id: string
          source: string
          tourist_tax_cents: number | null
        }
        Insert: {
          cancelled_at?: string | null
          check_in: string
          check_out: string
          created_at?: string
          currency?: string
          guest_name?: string | null
          guests: number
          id?: string
          name_removed_at?: string | null
          payout_cents: number
          property_id: string
          source: string
          tourist_tax_cents?: number | null
        }
        Update: {
          cancelled_at?: string | null
          check_in?: string
          check_out?: string
          created_at?: string
          currency?: string
          guest_name?: string | null
          guests?: number
          id?: string
          name_removed_at?: string | null
          payout_cents?: number
          property_id?: string
          source?: string
          tourist_tax_cents?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "booking_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "property"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_feed: {
        Row: {
          add_new: boolean
          choices_saved_at: string
          created_at: string
          kinds: string[]
          last_read_at: string | null
          skipped_property_ids: string[]
          token: string
          user_id: string
        }
        Insert: {
          add_new?: boolean
          choices_saved_at?: string
          created_at?: string
          kinds?: string[]
          last_read_at?: string | null
          skipped_property_ids?: string[]
          token: string
          user_id?: string
        }
        Update: {
          add_new?: boolean
          choices_saved_at?: string
          created_at?: string
          kinds?: string[]
          last_read_at?: string | null
          skipped_property_ids?: string[]
          token?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_feed_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "member"
            referencedColumns: ["user_id"]
          },
        ]
      }
      company: {
        Row: {
          catalog_key: string | null
          category: string
          archived_at: string | null
          city: string | null
          country: string | null
          notes: string | null
          postal_code: string | null
          street: string | null
          trades: string[]
          created_at: string
          id: string
          name: string
          website: string | null
        }
        Insert: {
          catalog_key?: string | null
          category?: string
          archived_at?: string | null
          city?: string | null
          country?: string | null
          notes?: string | null
          postal_code?: string | null
          street?: string | null
          trades?: string[]
          created_at?: string
          id?: string
          name: string
          website?: string | null
        }
        Update: {
          catalog_key?: string | null
          category?: string
          archived_at?: string | null
          city?: string | null
          country?: string | null
          notes?: string | null
          postal_code?: string | null
          street?: string | null
          trades?: string[]
          created_at?: string
          id?: string
          name?: string
          website?: string | null
        }
        Relationships: []
      }
      company_contact: {
        Row: {
          company_id: string
          created_at: string
          email: string | null
          id: string
          is_main: boolean
          name: string
          phone: string | null
          role: string | null
        }
        Insert: {
          company_id: string
          created_at?: string
          email?: string | null
          id?: string
          is_main?: boolean
          name: string
          phone?: string | null
          role?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          email?: string | null
          id?: string
          is_main?: boolean
          name?: string
          phone?: string | null
          role?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "company_contact_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "company"
            referencedColumns: ["id"]
          },
        ]
      }
      contract: {
        Row: {
          company_id: string | null
          coverage: string | null
          created_at: string
          extra_id: string | null
          id: string
          kind: string
          last_month: string | null
          name: string | null
          policy_number: string | null
          property_id: string
          renewal_date: string | null
          start_date: string | null
        }
        Insert: {
          company_id?: string | null
          coverage?: string | null
          created_at?: string
          extra_id?: string | null
          id?: string
          kind: string
          last_month?: string | null
          name?: string | null
          policy_number?: string | null
          property_id: string
          renewal_date?: string | null
          start_date?: string | null
        }
        Update: {
          company_id?: string | null
          coverage?: string | null
          created_at?: string
          extra_id?: string | null
          id?: string
          kind?: string
          last_month?: string | null
          name?: string | null
          policy_number?: string | null
          property_id?: string
          renewal_date?: string | null
          start_date?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contract_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "company"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_extra_id_fkey"
            columns: ["extra_id"]
            isOneToOne: false
            referencedRelation: "property"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "property"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_amount: {
        Row: {
          amount_cents: number
          contract_id: string
          created_at: string
          currency: string
          frequency: string
          id: string
          valid_from: string
        }
        Insert: {
          amount_cents: number
          contract_id: string
          created_at?: string
          currency?: string
          frequency: string
          id?: string
          valid_from: string
        }
        Update: {
          amount_cents?: number
          contract_id?: string
          created_at?: string
          currency?: string
          frequency?: string
          id?: string
          valid_from?: string
        }
        Relationships: [
          {
            foreignKeyName: "contract_amount_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contract"
            referencedColumns: ["id"]
          },
        ]
      }
      document: {
        Row: {
          category: string | null
          contract_id: string | null
          created_at: string
          expense_id: string | null
          extra_id: string | null
          id: string
          lease_id: string | null
          maintenance_id: string | null
          mime_type: string
          name: string
          note: string | null
          path: string
          property_id: string
          size_bytes: number
          uploaded_by: string
          utility_id: string | null
        }
        Insert: {
          category?: string | null
          contract_id?: string | null
          created_at?: string
          expense_id?: string | null
          extra_id?: string | null
          id?: string
          lease_id?: string | null
          maintenance_id?: string | null
          mime_type: string
          name: string
          note?: string | null
          path: string
          property_id: string
          size_bytes: number
          uploaded_by?: string
          utility_id?: string | null
        }
        Update: {
          category?: string | null
          contract_id?: string | null
          created_at?: string
          expense_id?: string | null
          extra_id?: string | null
          id?: string
          lease_id?: string | null
          maintenance_id?: string | null
          mime_type?: string
          name?: string
          note?: string | null
          path?: string
          property_id?: string
          size_bytes?: number
          uploaded_by?: string
          utility_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "document_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contract"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_expense_id_fkey"
            columns: ["expense_id"]
            isOneToOne: false
            referencedRelation: "expense"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_extra_id_fkey"
            columns: ["extra_id"]
            isOneToOne: false
            referencedRelation: "property"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_lease_id_fkey"
            columns: ["lease_id"]
            isOneToOne: false
            referencedRelation: "lease"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_maintenance_id_fkey"
            columns: ["maintenance_id"]
            isOneToOne: false
            referencedRelation: "maintenance"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "property"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_utility_id_fkey"
            columns: ["utility_id"]
            isOneToOne: false
            referencedRelation: "utility"
            referencedColumns: ["id"]
          },
        ]
      }
      exchange_rate: {
        Row: {
          created_at: string
          currency: string
          day: string
          per_eur: number
          source: string
        }
        Insert: {
          created_at?: string
          currency: string
          day: string
          per_eur: number
          source: string
        }
        Update: {
          created_at?: string
          currency?: string
          day?: string
          per_eur?: number
          source?: string
        }
        Relationships: []
      }
      expense: {
        Row: {
          amount_cents: number
          company_id: string | null
          created_at: string
          currency: string
          description: string
          extra_id: string | null
          id: string
          property_id: string
          spent_on: string
        }
        Insert: {
          amount_cents: number
          company_id?: string | null
          created_at?: string
          currency?: string
          description: string
          extra_id?: string | null
          id?: string
          property_id: string
          spent_on: string
        }
        Update: {
          amount_cents?: number
          company_id?: string | null
          created_at?: string
          currency?: string
          description?: string
          extra_id?: string | null
          id?: string
          property_id?: string
          spent_on?: string
        }
        Relationships: [
          {
            foreignKeyName: "expense_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "company"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expense_extra_id_fkey"
            columns: ["extra_id"]
            isOneToOne: false
            referencedRelation: "property"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expense_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "property"
            referencedColumns: ["id"]
          },
        ]
      }
      home_lease: {
        Row: {
          cancelled_at: string | null
          created_at: string
          currency: string
          deposit_cents: number | null
          deposit_paid_on: string | null
          deposit_returned_cents: number | null
          deposit_returned_on: string | null
          due_day: number | null
          end_date: string | null
          extra_id: string | null
          id: string
          landlord_name: string | null
          notice_months: number | null
          property_id: string
          start_date: string
        }
        Insert: {
          cancelled_at?: string | null
          created_at?: string
          currency?: string
          deposit_cents?: number | null
          deposit_paid_on?: string | null
          deposit_returned_cents?: number | null
          deposit_returned_on?: string | null
          due_day?: number | null
          end_date?: string | null
          extra_id?: string | null
          id?: string
          landlord_name?: string | null
          notice_months?: number | null
          property_id: string
          start_date: string
        }
        Update: {
          cancelled_at?: string | null
          created_at?: string
          currency?: string
          deposit_cents?: number | null
          deposit_paid_on?: string | null
          deposit_returned_cents?: number | null
          deposit_returned_on?: string | null
          due_day?: number | null
          end_date?: string | null
          extra_id?: string | null
          id?: string
          landlord_name?: string | null
          notice_months?: number | null
          property_id?: string
          start_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "home_lease_extra_id_fkey"
            columns: ["extra_id"]
            isOneToOne: false
            referencedRelation: "property"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "home_lease_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "property"
            referencedColumns: ["id"]
          },
        ]
      }
      home_rent: {
        Row: {
          amount_cents: number
          created_at: string
          currency: string
          home_lease_id: string
          id: string
          valid_from: string
        }
        Insert: {
          amount_cents: number
          created_at?: string
          currency?: string
          home_lease_id: string
          id?: string
          valid_from: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          currency?: string
          home_lease_id?: string
          id?: string
          valid_from?: string
        }
        Relationships: [
          {
            foreignKeyName: "home_rent_home_lease_id_fkey"
            columns: ["home_lease_id"]
            isOneToOne: false
            referencedRelation: "home_lease"
            referencedColumns: ["id"]
          },
        ]
      }
      invitation: {
        Row: {
          accepted_at: string | null
          cancelled_at: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          is_admin: boolean
          name: string
          roles: Json
          token_hash: string
        }
        Insert: {
          accepted_at?: string | null
          cancelled_at?: string | null
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          is_admin?: boolean
          name?: string
          roles?: Json
          token_hash: string
        }
        Update: {
          accepted_at?: string | null
          cancelled_at?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          is_admin?: boolean
          name?: string
          roles?: Json
          token_hash?: string
        }
        Relationships: []
      }
      lease: {
        Row: {
          cancelled_at: string | null
          created_at: string
          currency: string
          deposit_cents: number | null
          deposit_paid_on: string | null
          deposit_return_note: string | null
          deposit_returned_cents: number | null
          deposit_returned_on: string | null
          documents_review_after: string | null
          due_day: number | null
          end_date: string | null
          id: string
          notice_months: number | null
          property_id: string
          start_date: string
        }
        Insert: {
          cancelled_at?: string | null
          created_at?: string
          currency?: string
          deposit_cents?: number | null
          deposit_paid_on?: string | null
          deposit_return_note?: string | null
          deposit_returned_cents?: number | null
          deposit_returned_on?: string | null
          documents_review_after?: string | null
          due_day?: number | null
          end_date?: string | null
          id?: string
          notice_months?: number | null
          property_id: string
          start_date: string
        }
        Update: {
          cancelled_at?: string | null
          created_at?: string
          currency?: string
          deposit_cents?: number | null
          deposit_paid_on?: string | null
          deposit_return_note?: string | null
          deposit_returned_cents?: number | null
          deposit_returned_on?: string | null
          documents_review_after?: string | null
          due_day?: number | null
          end_date?: string | null
          id?: string
          notice_months?: number | null
          property_id?: string
          start_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "lease_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "property"
            referencedColumns: ["id"]
          },
        ]
      }
      maintenance: {
        Row: {
          company_id: string | null
          cost_cents: number | null
          created_at: string
          currency: string
          done_on: string
          extra_id: string | null
          id: string
          notes: string | null
          paid_by: string
          property_id: string
          removed_at: string | null
          work: string
        }
        Insert: {
          company_id?: string | null
          cost_cents?: number | null
          created_at?: string
          currency?: string
          done_on: string
          extra_id?: string | null
          id?: string
          notes?: string | null
          paid_by: string
          property_id: string
          removed_at?: string | null
          work: string
        }
        Update: {
          company_id?: string | null
          cost_cents?: number | null
          created_at?: string
          currency?: string
          done_on?: string
          extra_id?: string | null
          id?: string
          notes?: string | null
          paid_by?: string
          property_id?: string
          removed_at?: string | null
          work?: string
        }
        Relationships: [
          {
            foreignKeyName: "maintenance_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "company"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "maintenance_extra_id_fkey"
            columns: ["extra_id"]
            isOneToOne: false
            referencedRelation: "property"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "maintenance_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "property"
            referencedColumns: ["id"]
          },
        ]
      }
      member: {
        Row: {
          created_at: string
          display_currency: string
          display_name: string
          is_admin: boolean
          getting_started_hidden_at: string | null
          motion: string
          shortcuts: boolean
          last_company_id: string | null
          locale: string
          removed_at: string | null
          theme: string
          user_id: string
        }
        Insert: {
          created_at?: string
          display_currency?: string
          display_name?: string
          is_admin?: boolean
          getting_started_hidden_at?: string | null
          motion?: string
          shortcuts?: boolean
          last_company_id?: string | null
          locale?: string
          removed_at?: string | null
          theme?: string
          user_id: string
        }
        Update: {
          created_at?: string
          display_currency?: string
          display_name?: string
          is_admin?: boolean
          getting_started_hidden_at?: string | null
          motion?: string
          shortcuts?: boolean
          last_company_id?: string | null
          locale?: string
          removed_at?: string | null
          theme?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_last_company_id_fkey"
            columns: ["last_company_id"]
            isOneToOne: false
            referencedRelation: "organization"
            referencedColumns: ["id"]
          },
        ]
      }
      membership: {
        Row: {
          organization_id: string
          role: string
          user_id: string
        }
        Insert: {
          organization_id: string
          role: string
          user_id: string
        }
        Update: {
          organization_id?: string
          role?: string
          user_id?: string
        }
        Relationships: []
      }
      organization: {
        Row: {
          archived_at: string | null
          created_at: string
          id: string
          logo_path: string | null
          name: string | null
          slug: string
          time_zone: string | null
        }
        Insert: {
          archived_at?: string | null
          created_at?: string
          id?: string
          logo_path?: string | null
          name?: string | null
          slug?: string
          time_zone?: string | null
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          id?: string
          logo_path?: string | null
          name?: string | null
          slug?: string
          time_zone?: string | null
        }
        Relationships: []
      }
      property: {
        Row: {
          organization_id: string
          archived_at: string | null
          berth_length: number | null
          berth_width: number | null
          building_floors: number | null
          cadastral_branch: string | null
          cadastral_municipality: string | null
          cadastral_office: string | null
          cadastral_parcel_number: string | null
          city: string
          country: string
          created_at: string
          currency: string
          floor: string | null
          housing: string | null
          id: string
          land_register: Json
          living_area: number | null
          loan_amount_cents: number | null
          loan_end: string | null
          loan_payment_cents: number | null
          loan_start: string | null
          main_property_id: string | null
          name: string | null
          own_funds_cents: number | null
          ownership: string
          payment: string | null
          payment_note: string | null
          photo_path: string | null
          photo_x: number | null
          photo_y: number | null
          photo_zoom: number | null
          plot_area: number | null
          postal_code: string | null
          purchase_price_cents: number | null
          purchase_year: number | null
          rooms: number | null
          sale_price_cents: number | null
          setup_hidden_at: string | null
          sold_on: string | null
          space_number: string | null
          street: string
          type: string
          year_built: number | null
        }
        Insert: {
          organization_id?: string
          archived_at?: string | null
          berth_length?: number | null
          berth_width?: number | null
          building_floors?: number | null
          cadastral_branch?: string | null
          cadastral_municipality?: string | null
          cadastral_office?: string | null
          cadastral_parcel_number?: string | null
          city: string
          country?: string
          created_at?: string
          currency?: string
          floor?: string | null
          housing?: string | null
          id?: string
          land_register?: Json
          living_area?: number | null
          loan_amount_cents?: number | null
          loan_end?: string | null
          loan_payment_cents?: number | null
          loan_start?: string | null
          main_property_id?: string | null
          name?: string | null
          own_funds_cents?: number | null
          ownership?: string
          payment?: string | null
          payment_note?: string | null
          photo_path?: string | null
          photo_x?: number | null
          photo_y?: number | null
          photo_zoom?: number | null
          plot_area?: number | null
          postal_code?: string | null
          purchase_price_cents?: number | null
          purchase_year?: number | null
          rooms?: number | null
          sale_price_cents?: number | null
          setup_hidden_at?: string | null
          sold_on?: string | null
          space_number?: string | null
          street: string
          type?: string
          year_built?: number | null
        }
        Update: {
          organization_id?: string
          archived_at?: string | null
          berth_length?: number | null
          berth_width?: number | null
          building_floors?: number | null
          cadastral_branch?: string | null
          cadastral_municipality?: string | null
          cadastral_office?: string | null
          cadastral_parcel_number?: string | null
          city?: string
          country?: string
          created_at?: string
          currency?: string
          floor?: string | null
          housing?: string | null
          id?: string
          land_register?: Json
          living_area?: number | null
          loan_amount_cents?: number | null
          loan_end?: string | null
          loan_payment_cents?: number | null
          loan_start?: string | null
          main_property_id?: string | null
          name?: string | null
          own_funds_cents?: number | null
          ownership?: string
          payment?: string | null
          payment_note?: string | null
          photo_path?: string | null
          photo_x?: number | null
          photo_y?: number | null
          photo_zoom?: number | null
          plot_area?: number | null
          postal_code?: string | null
          purchase_price_cents?: number | null
          purchase_year?: number | null
          rooms?: number | null
          sale_price_cents?: number | null
          setup_hidden_at?: string | null
          sold_on?: string | null
          space_number?: string | null
          street?: string
          type?: string
          year_built?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "property_main_property_id_fkey"
            columns: ["main_property_id"]
            isOneToOne: false
            referencedRelation: "property"
            referencedColumns: ["id"]
          },
        ]
      }
      property_link: {
        Row: {
          created_at: string
          id: string
          main_property_id: string | null
          property_id: string
          valid_from: string
        }
        Insert: {
          created_at?: string
          id?: string
          main_property_id?: string | null
          property_id: string
          valid_from: string
        }
        Update: {
          created_at?: string
          id?: string
          main_property_id?: string | null
          property_id?: string
          valid_from?: string
        }
        Relationships: [
          {
            foreignKeyName: "property_link_main_property_id_fkey"
            columns: ["main_property_id"]
            isOneToOne: false
            referencedRelation: "property"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "property_link_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "property"
            referencedColumns: ["id"]
          },
        ]
      }
      property_use: {
        Row: {
          created_at: string
          id: string
          property_id: string
          use: string
          valid_from: string
        }
        Insert: {
          created_at?: string
          id?: string
          property_id: string
          use: string
          valid_from: string
        }
        Update: {
          created_at?: string
          id?: string
          property_id?: string
          use?: string
          valid_from?: string
        }
        Relationships: [
          {
            foreignKeyName: "property_use_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "property"
            referencedColumns: ["id"]
          },
        ]
      }
      provider: {
        Row: {
          company_id: string | null
          contract_ends_on: string | null
          contract_id: string | null
          created_at: string
          customer_number: string | null
          id: string
          notice_days: number | null
          utility_id: string | null
          valid_from: string
        }
        Insert: {
          company_id?: string | null
          contract_ends_on?: string | null
          contract_id?: string | null
          created_at?: string
          customer_number?: string | null
          id?: string
          notice_days?: number | null
          utility_id?: string | null
          valid_from: string
        }
        Update: {
          company_id?: string | null
          contract_ends_on?: string | null
          contract_id?: string | null
          created_at?: string
          customer_number?: string | null
          id?: string
          notice_days?: number | null
          utility_id?: string | null
          valid_from?: string
        }
        Relationships: [
          {
            foreignKeyName: "provider_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "company"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contract"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_utility_id_fkey"
            columns: ["utility_id"]
            isOneToOne: false
            referencedRelation: "utility"
            referencedColumns: ["id"]
          },
        ]
      }
      reminder: {
        Row: {
          organization_id: string
          contract_id: string | null
          created_at: string
          created_by: string
          done_at: string | null
          done_by: string | null
          due_on: string
          extra_id: string | null
          id: string
          maintenance_id: string | null
          notes: string | null
          property_id: string | null
          provider_id: string | null
          repeat: string
          repeat_of: string | null
          starts_on: string
          title: string
        }
        Insert: {
          organization_id?: string
          contract_id?: string | null
          created_at?: string
          created_by?: string
          done_at?: string | null
          done_by?: string | null
          due_on: string
          extra_id?: string | null
          id?: string
          maintenance_id?: string | null
          notes?: string | null
          property_id?: string | null
          provider_id?: string | null
          repeat?: string
          repeat_of?: string | null
          starts_on: string
          title: string
        }
        Update: {
          organization_id?: string
          contract_id?: string | null
          created_at?: string
          created_by?: string
          done_at?: string | null
          done_by?: string | null
          due_on?: string
          extra_id?: string | null
          id?: string
          maintenance_id?: string | null
          notes?: string | null
          property_id?: string | null
          provider_id?: string | null
          repeat?: string
          repeat_of?: string | null
          starts_on?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "reminder_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: true
            referencedRelation: "contract"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reminder_extra_id_fkey"
            columns: ["extra_id"]
            isOneToOne: false
            referencedRelation: "property"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reminder_maintenance_id_fkey"
            columns: ["maintenance_id"]
            isOneToOne: false
            referencedRelation: "maintenance"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reminder_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "property"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reminder_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: true
            referencedRelation: "provider"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reminder_repeat_of_fkey"
            columns: ["repeat_of"]
            isOneToOne: false
            referencedRelation: "reminder"
            referencedColumns: ["id"]
          },
        ]
      }
      rent_payment: {
        Row: {
          created_at: string
          created_by: string
          home_lease_id: string | null
          id: string
          lease_id: string | null
          month: string
          paid_on: string
        }
        Insert: {
          created_at?: string
          created_by?: string
          home_lease_id?: string | null
          id?: string
          lease_id?: string | null
          month: string
          paid_on: string
        }
        Update: {
          created_at?: string
          created_by?: string
          home_lease_id?: string | null
          id?: string
          lease_id?: string | null
          month?: string
          paid_on?: string
        }
        Relationships: [
          {
            foreignKeyName: "rent_payment_home_lease_id_fkey"
            columns: ["home_lease_id"]
            isOneToOne: false
            referencedRelation: "home_lease"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rent_payment_lease_id_fkey"
            columns: ["lease_id"]
            isOneToOne: false
            referencedRelation: "lease"
            referencedColumns: ["id"]
          },
        ]
      }
      rent_period: {
        Row: {
          amount_cents: number
          created_at: string
          currency: string
          id: string
          lease_id: string
          valid_from: string
        }
        Insert: {
          amount_cents: number
          created_at?: string
          currency?: string
          id?: string
          lease_id: string
          valid_from: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          currency?: string
          id?: string
          lease_id?: string
          valid_from?: string
        }
        Relationships: [
          {
            foreignKeyName: "rent_period_lease_id_fkey"
            columns: ["lease_id"]
            isOneToOne: false
            referencedRelation: "lease"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant: {
        Row: {
          contact_cleared_at: string | null
          created_at: string
          email: string | null
          first_name: string
          id: string
          last_name: string
          lease_id: string
          oib: string | null
          phone: string | null
          removed_at: string | null
          review_after: string | null
        }
        Insert: {
          contact_cleared_at?: string | null
          created_at?: string
          email?: string | null
          first_name: string
          id?: string
          last_name: string
          lease_id: string
          oib?: string | null
          phone?: string | null
          removed_at?: string | null
          review_after?: string | null
        }
        Update: {
          contact_cleared_at?: string | null
          created_at?: string
          email?: string | null
          first_name?: string
          id?: string
          last_name?: string
          lease_id?: string
          oib?: string | null
          phone?: string | null
          removed_at?: string | null
          review_after?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tenant_lease_id_fkey"
            columns: ["lease_id"]
            isOneToOne: false
            referencedRelation: "lease"
            referencedColumns: ["id"]
          },
        ]
      }
      sign_in_link: {
        Row: {
          created_at: string
          created_by: string
          expires_at: string
          id: string
          token_hash: string
          used_at: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string
          expires_at?: string
          id?: string
          token_hash: string
          used_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          expires_at?: string
          id?: string
          token_hash?: string
          used_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sign_in_link_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "member"
            referencedColumns: ["user_id"]
          },
        ]
      }
      tenant_bill: {
        Row: {
          amount_cents: number
          created_at: string
          currency: string
          id: string
          month: string
          utility_id: string
        }
        Insert: {
          amount_cents: number
          created_at?: string
          currency?: string
          id?: string
          month: string
          utility_id: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          currency?: string
          id?: string
          month?: string
          utility_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_bill_utility_id_fkey"
            columns: ["utility_id"]
            isOneToOne: false
            referencedRelation: "utility"
            referencedColumns: ["id"]
          },
        ]
      }
      utility: {
        Row: {
          created_at: string
          id: string
          kind: string
          last_month: string | null
          meter_number: string | null
          name: string | null
          property_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          kind: string
          last_month?: string | null
          meter_number?: string | null
          name?: string | null
          property_id: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          last_month?: string | null
          meter_number?: string | null
          name?: string | null
          property_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "utility_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "property"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      latest_rate: {
        Row: {
          currency: string | null
          day: string | null
          per_eur: number | null
        }
        Relationships: []
      }
    }
    Functions: {
      claim_first_owner: { Args: never; Returns: boolean }
      company_slug: { Args: { p_name: string }; Returns: string }
      remove_company: { Args: { p_id: string }; Returns: undefined }
      end_my_session: { Args: { target: string }; Returns: undefined }
      my_sessions: {
        Args: never
        Returns: {
          created_at: string
          current: boolean
          id: string
          last_active: string
          user_agent: string
        }[]
      }
      complete_reminder: { Args: { p_id: string }; Returns: undefined }
      cost_first_month: { Args: { p_contract_id: string }; Returns: string }
      add_extras: { Args: { p_extras: Json; p_main: string }; Returns: string[] }
      unlink_extra: {
        Args: { p_address: Json; p_extra: string; p_on: string; p_use: string }
        Returns: undefined
      }
      end_extra: {
        Args: { p_extra: string; p_on: string; p_price_cents?: number }
        Returns: undefined
      }
      link_extra: { Args: { p_extra: string; p_main: string; p_on: string }; Returns: undefined }
      move_extra_document: { Args: { p_document: string; p_path: string }; Returns: undefined }
      create_property: {
        Args: { p_extras: Json; p_property: Json; p_use: string }
        Returns: string
      }
      create_lease: {
        Args: {
          p_deposit_cents?: number
          p_end_date?: string
          p_notice_months?: number
          p_previous_end?: string
          p_property_id: string
          p_rent_cents: number
          p_start_date: string
          p_tenants: Json
        }
        Returns: string
      }
      first_providers: { Args: { p_tables: Json }; Returns: undefined }
      home_rent_first: { Args: { p_home_lease_id: string }; Returns: string }
      is_member: { Args: never; Returns: boolean }
      cancel_invitation: { Args: { p_id: string }; Returns: undefined }
      create_invitation: {
        Args: { p_admin: boolean; p_email: string; p_name: string; p_roles: Json; p_token_hash: string }
        Returns: string
      }
      is_admin: { Args: never; Returns: boolean }
      renew_invitation: { Args: { p_id: string; p_token_hash: string }; Returns: undefined }
      member_directory: {
        Args: never
        Returns: {
          display_name: string
          email: string
          is_admin: boolean
          last_active: string | null
          user_id: string
        }[]
      }
      remove_member: { Args: { p_user: string }; Returns: undefined }
      set_admin: { Args: { p_admin: boolean; p_user: string }; Returns: undefined }
      storage_usage: {
        Args: never
        Returns: {
          data_bytes: number
          file_bytes: number
          files: number
        }[]
      }
      reminder_next: {
        Args: { p_due_on: string; p_repeat: string; p_starts_on: string }
        Returns: string
      }
      remove_old_guest_names: { Args: never; Returns: number }
      reopen_reminder: { Args: { p_id: string }; Returns: undefined }
      restore_backup: {
        Args: { p_profile: Json; p_tables: Json }
        Returns: undefined
      }
      save_contractor_contacts: {
        Args: { p_company: string; p_contacts: Json }
        Returns: undefined
      }
      save_property_uses: {
        Args: { p_property_id: string; p_type?: string; p_uses: Json }
        Returns: undefined
      }
      update_lease: {
        Args: {
          p_deposit_cents?: number
          p_deposit_paid_on?: string
          p_end_date?: string
          p_lease_id: string
          p_notice_months?: number
          p_rent_cents: number
          p_start_date: string
          p_tenants: Json
        }
        Returns: undefined
      }
    }
    Enums: {
      [_ in never]: never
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const
