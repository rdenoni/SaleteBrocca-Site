/* Tipos do banco, escritos à mão para casar com supabase/migrations/20261117120000_area_do_aluno.sql.
   Serão trocados pelos tipos gerados (`supabase gen types typescript`) quando o projeto Supabase existir.
   `type` (não `interface`): o supabase-js exige tipos com assinatura de índice implícita. */

import type { DashboardItem } from "@/lib/dashboard/catalog";

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type EnrollmentStatus = "active" | "refunded" | "chargeback" | "canceled";
export type EnrollmentSource = "kiwify" | "hotmart" | "manual";
export type ProfileStatus = "active" | "pending" | "expired" | "blocked";
export type UserRole = "admin" | "editor" | "support" | "student";
export type TransactionStatus = "paid" | "pending" | "refunded" | "chargeback" | "canceled";
export type TransactionPlatform = "kiwify" | "hotmart" | "manual";
export type LeadStatus = "new" | "contacted" | "converted" | "lost";
export type LeadSource = "avaliacao" | "contato" | "checkout" | "manual";
export type SupportTicketStatus = "open" | "answered" | "closed";
export type SupportTicketCategory = "acesso" | "pagamento" | "curso" | "tecnico" | "lgpd" | "outro";
export type UserSessionStatus = "active" | "idle" | "revoked";
export type CertificateStatus = "issued" | "revoked";
export type AssessmentKind = "module_quiz" | "lesson_quiz" | "final";
export type AssessmentOption = { id: string; text: string };
export type CalcomTriageStatus = "nova" | "em_triagem" | "confirmada" | "atendida" | "cancelada" | "no_show";
export type CalcomPriority = "normal" | "alta" | "urgente";
export type CalcomSource = "calcom_api" | "calcom_webhook" | "manual";

export type Database = {
  public: {
    Tables: {
      dashboard_items: {
        Row: DashboardItem;
        Insert: DashboardItem;
        Update: Partial<DashboardItem>;
        Relationships: [];
      };
      enrollments: {
        Row: {
          id: string;
          email: string;
          user_id: string | null;
          course_slug: string;
          status: EnrollmentStatus;
          source: EnrollmentSource;
          order_id: string;
          product_id: string | null;
          expires_at?: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          email: string;
          user_id?: string | null;
          course_slug: string;
          status: EnrollmentStatus;
          source?: EnrollmentSource;
          order_id: string;
          product_id?: string | null;
          expires_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          email?: string;
          user_id?: string | null;
          course_slug?: string;
          status?: EnrollmentStatus;
          source?: EnrollmentSource;
          order_id?: string;
          product_id?: string | null;
          expires_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      kiwify_events: {
        Row: {
          id: number;
          order_id: string;
          event_type: string;
          order_status: string | null;
          payload: Json;
          received_at: string;
          processed_at: string | null;
          error: string | null;
        };
        Insert: {
          id?: never;
          order_id: string;
          event_type: string;
          order_status?: string | null;
          payload: Json;
          received_at?: string;
          processed_at?: string | null;
          error?: string | null;
        };
        Update: {
          id?: never;
          order_id?: string;
          event_type?: string;
          order_status?: string | null;
          payload?: Json;
          received_at?: string;
          processed_at?: string | null;
          error?: string | null;
        };
        Relationships: [];
      };
      lesson_progress: {
        Row: {
          user_id: string;
          course_slug: string;
          lesson_code: string;
          completed_at: string;
        };
        Insert: {
          user_id?: string;
          course_slug: string;
          lesson_code: string;
          completed_at?: string;
        };
        Update: {
          user_id?: string;
          course_slug?: string;
          lesson_code?: string;
          completed_at?: string;
        };
        Relationships: [];
      };
      /* supabase/migrations/20261123130000_lesson_notes.sql */
      lesson_notes: {
        Row: {
          user_id: string;
          course_slug: string;
          lesson_code: string;
          body: string;
          updated_at: string;
        };
        Insert: {
          user_id?: string;
          course_slug: string;
          lesson_code: string;
          body?: string;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          course_slug?: string;
          lesson_code?: string;
          body?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      /* supabase/migrations/20261120120000_lesson_videos.sql: o aluno só lê; quem grava é o servidor. */
      lesson_videos: {
        Row: {
          course_slug: string;
          lesson_code: string;
          provider: "mux";
          asset_id: string;
          playback_id: string;
          duration_seconds: number | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          course_slug: string;
          lesson_code: string;
          provider?: "mux";
          asset_id: string;
          playback_id: string;
          duration_seconds?: number | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          course_slug?: string;
          lesson_code?: string;
          provider?: "mux";
          asset_id?: string;
          playback_id?: string;
          duration_seconds?: number | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      /* supabase/migrations/20261124120000_admin_foundation.sql */
      profiles: {
        Row: {
          id: string;
          email: string;
          full_name: string;
          phone: string | null;
          status: ProfileStatus;
          expires_at: string | null;
          attribution: Json;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          email: string;
          full_name?: string;
          phone?: string | null;
          status?: ProfileStatus;
          expires_at?: string | null;
          attribution?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          email?: string;
          full_name?: string;
          phone?: string | null;
          status?: ProfileStatus;
          expires_at?: string | null;
          attribution?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      user_roles: {
        Row: {
          user_id: string;
          role: UserRole;
          granted_by: string | null;
          created_at: string;
        };
        Insert: {
          user_id: string;
          role: UserRole;
          granted_by?: string | null;
          created_at?: string;
        };
        Update: {
          user_id?: string;
          role?: UserRole;
          granted_by?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      admin_audit_logs: {
        Row: {
          id: number;
          admin_id: string | null;
          admin_email: string | null;
          action: string;
          target_type: string | null;
          target_id: string | null;
          metadata: Json;
          ip_address: string | null;
          created_at: string;
        };
        Insert: {
          id?: never;
          admin_id?: string | null;
          admin_email?: string | null;
          action: string;
          target_type?: string | null;
          target_id?: string | null;
          metadata?: Json;
          ip_address?: string | null;
          created_at?: string;
        };
        Update: {
          id?: never;
        };
        Relationships: [];
      };
      /* supabase/migrations/20261124130000_admin_cms_visual.sql */
      hero_slides: {
        Row: {
          id: string;
          slug: string;
          title: string;
          text: string;
          badge: string | null;
          cta_label: string;
          cta_href: string | null;
          media_type: "image" | "video";
          media_url: string;
          image_position: string;
          tone: "blue" | "color";
          sort_order: number;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          slug: string;
          title: string;
          text?: string;
          badge?: string | null;
          cta_label?: string;
          cta_href?: string | null;
          media_type?: "image" | "video";
          media_url: string;
          image_position?: string;
          tone?: "blue" | "color";
          sort_order?: number;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          slug?: string;
          title?: string;
          text?: string;
          badge?: string | null;
          cta_label?: string;
          cta_href?: string | null;
          media_type?: "image" | "video";
          media_url?: string;
          image_position?: string;
          tone?: "blue" | "color";
          sort_order?: number;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      testimonials: {
        Row: {
          id: string;
          author_name: string;
          author_role: string;
          quote: string;
          photo_url: string | null;
          sort_order: number;
          is_published: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          author_name: string;
          author_role?: string;
          quote: string;
          photo_url?: string | null;
          sort_order?: number;
          is_published?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          author_name?: string;
          author_role?: string;
          quote?: string;
          photo_url?: string | null;
          sort_order?: number;
          is_published?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      site_settings: {
        Row: {
          key: string;
          value: Json;
          updated_by: string | null;
          updated_at: string;
        };
        Insert: {
          key: string;
          value?: Json;
          updated_by?: string | null;
          updated_at?: string;
        };
        Update: {
          key?: string;
          value?: Json;
          updated_by?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      /* supabase/migrations/20261124140000_admin_etapas_2_3_4.sql */
      articles: {
        Row: {
          id: string;
          slug: string;
          title: string;
          excerpt: string;
          category_slug: string;
          cover_url: string | null;
          cover_alt: string;
          body_markdown: string;
          featured: boolean;
          status: "draft" | "published";
          published_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          slug: string;
          title: string;
          excerpt?: string;
          category_slug?: string;
          cover_url?: string | null;
          cover_alt?: string;
          body_markdown?: string;
          featured?: boolean;
          status?: "draft" | "published";
          published_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          slug?: string;
          title?: string;
          excerpt?: string;
          category_slug?: string;
          cover_url?: string | null;
          cover_alt?: string;
          body_markdown?: string;
          featured?: boolean;
          status?: "draft" | "published";
          published_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      podcasts: {
        Row: {
          id: string;
          episode_number: number;
          slug: string;
          title: string;
          summary: string;
          topics: string[];
          lesson_codes: string[];
          audio_url: string | null;
          status: "draft" | "published";
          published_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          episode_number?: number;
          slug: string;
          title: string;
          summary?: string;
          topics?: string[];
          lesson_codes?: string[];
          audio_url?: string | null;
          status?: "draft" | "published";
          published_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          episode_number?: number;
          slug?: string;
          title?: string;
          summary?: string;
          topics?: string[];
          lesson_codes?: string[];
          audio_url?: string | null;
          status?: "draft" | "published";
          published_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      blocked_ips: {
        Row: {
          id: string;
          ip_address: string;
          reason: string;
          blocked_by: string | null;
          expires_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          ip_address: string;
          reason?: string;
          blocked_by?: string | null;
          expires_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          ip_address?: string;
          reason?: string;
          blocked_by?: string | null;
          expires_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      hotmart_events: {
        Row: {
          id: number;
          transaction_id: string;
          event_type: string;
          order_status: string | null;
          payload: Json;
          received_at: string;
          processed_at: string | null;
          error: string | null;
        };
        Insert: {
          id?: never;
          transaction_id: string;
          event_type: string;
          order_status?: string | null;
          payload: Json;
          received_at?: string;
          processed_at?: string | null;
          error?: string | null;
        };
        Update: {
          id?: never;
          transaction_id?: string;
          event_type?: string;
          order_status?: string | null;
          payload?: Json;
          received_at?: string;
          processed_at?: string | null;
          error?: string | null;
        };
        Relationships: [];
      };
      transactions: {
        Row: {
          id: string;
          platform: TransactionPlatform;
          order_id: string;
          customer_name: string;
          customer_email: string;
          user_id: string | null;
          product_name: string;
          course_slug: string | null;
          gross_amount_cents: number;
          fee_amount_cents: number;
          net_amount_cents: number;
          currency: string;
          status: TransactionStatus;
          refund_reason: string | null;
          occurred_at: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          platform: TransactionPlatform;
          order_id: string;
          customer_name?: string;
          customer_email: string;
          user_id?: string | null;
          product_name?: string;
          course_slug?: string | null;
          gross_amount_cents?: number;
          fee_amount_cents?: number;
          net_amount_cents?: number;
          currency?: string;
          status: TransactionStatus;
          refund_reason?: string | null;
          occurred_at?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          platform?: TransactionPlatform;
          order_id?: string;
          customer_name?: string;
          customer_email?: string;
          user_id?: string | null;
          product_name?: string;
          course_slug?: string | null;
          gross_amount_cents?: number;
          fee_amount_cents?: number;
          net_amount_cents?: number;
          currency?: string;
          status?: TransactionStatus;
          refund_reason?: string | null;
          occurred_at?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      /* supabase/migrations/20261124150000_admin_etapas_5_6_7_8.sql */
      leads: {
        Row: {
          id: string;
          name: string;
          email: string;
          whatsapp: string;
          source: LeadSource;
          status: LeadStatus;
          tags: string[];
          utm: Json;
          notes: string;
          converted_user_id: string | null;
          created_at: string;
          consent_at: string | null;
          consent_version: string | null;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          email?: string;
          whatsapp?: string;
          source?: LeadSource;
          status?: LeadStatus;
          tags?: string[];
          utm?: Json;
          notes?: string;
          converted_user_id?: string | null;
          created_at?: string;
          consent_at?: string | null;
          consent_version?: string | null;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          email?: string;
          whatsapp?: string;
          source?: LeadSource;
          status?: LeadStatus;
          tags?: string[];
          utm?: Json;
          notes?: string;
          converted_user_id?: string | null;
          created_at?: string;
          consent_at?: string | null;
          consent_version?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      support_tickets: {
        Row: {
          id: string;
          ticket_number: number;
          user_id: string | null;
          requester_name: string;
          requester_email: string;
          subject: string;
          category: SupportTicketCategory;
          status: SupportTicketStatus;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          ticket_number?: never;
          user_id?: string | null;
          requester_name?: string;
          requester_email: string;
          subject: string;
          category?: SupportTicketCategory;
          status?: SupportTicketStatus;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          ticket_number?: never;
          user_id?: string | null;
          requester_name?: string;
          requester_email?: string;
          subject?: string;
          category?: SupportTicketCategory;
          status?: SupportTicketStatus;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      support_messages: {
        Row: {
          id: string;
          ticket_id: string;
          sender_type: "user" | "admin";
          sender_id: string | null;
          sender_email: string;
          body: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          ticket_id: string;
          sender_type: "user" | "admin";
          sender_id?: string | null;
          sender_email?: string;
          body: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          ticket_id?: string;
          sender_type?: "user" | "admin";
          sender_id?: string | null;
          sender_email?: string;
          body?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      user_sessions: {
        Row: {
          id: string;
          user_id: string | null;
          user_email: string;
          session_key: string;
          status: UserSessionStatus;
          ip_address: string;
          user_agent: string;
          device_label: string;
          city: string | null;
          region: string | null;
          country: string | null;
          latitude: number | null;
          longitude: number | null;
          last_seen_at: string;
          created_at: string;
          auth_session_id: string | null;
        };
        Insert: {
          id?: string;
          user_id?: string | null;
          user_email?: string;
          session_key: string;
          status?: UserSessionStatus;
          ip_address?: string;
          user_agent?: string;
          device_label?: string;
          city?: string | null;
          region?: string | null;
          country?: string | null;
          latitude?: number | null;
          longitude?: number | null;
          last_seen_at?: string;
          created_at?: string;
          auth_session_id?: string | null;
        };
        Update: {
          id?: string;
          user_id?: string | null;
          user_email?: string;
          session_key?: string;
          status?: UserSessionStatus;
          ip_address?: string;
          user_agent?: string;
          device_label?: string;
          city?: string | null;
          region?: string | null;
          country?: string | null;
          latitude?: number | null;
          longitude?: number | null;
          last_seen_at?: string;
          created_at?: string;
          auth_session_id?: string | null;
        };
        Relationships: [];
      };
      /* supabase/migrations/20261124160000_admin_etapas_9_10.sql */
      backup_history: {
        Row: {
          id: string;
          destination: "download" | "github" | "restore";
          filename: string;
          tables_count: number;
          rows_count: number;
          size_bytes: number;
          sha256: string;
          created_by: string | null;
          created_by_email: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          destination: "download" | "github" | "restore";
          filename: string;
          tables_count?: number;
          rows_count?: number;
          size_bytes?: number;
          sha256?: string;
          created_by?: string | null;
          created_by_email?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          destination?: "download" | "github" | "restore";
          filename?: string;
          tables_count?: number;
          rows_count?: number;
          size_bytes?: number;
          sha256?: string;
          created_by?: string | null;
          created_by_email?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      admin_emails: {
        Row: {
          id: string;
          thread_id: string;
          direction: "inbound" | "outbound";
          from_email: string;
          to_email: string;
          subject: string;
          body_text: string;
          status: "unread" | "read" | "replied" | "archived";
          external_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          thread_id: string;
          direction: "inbound" | "outbound";
          from_email: string;
          to_email: string;
          subject?: string;
          body_text?: string;
          status?: "unread" | "read" | "replied" | "archived";
          external_id?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          thread_id?: string;
          direction?: "inbound" | "outbound";
          from_email?: string;
          to_email?: string;
          subject?: string;
          body_text?: string;
          status?: "unread" | "read" | "replied" | "archived";
          external_id?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      certificates: {
        Row: {
          id: string;
          user_id: string | null;
          course_slug: string;
          certificate_number: string;
          verification_token_hash: string;
          workload_minutes: number;
          final_score: number | null;
          status: CertificateStatus;
          issued_at: string;
          pdf_storage_path: string;
          student_name_snapshot: string;
          course_title_snapshot: string;
          course_content_snapshot: string;
          instructor_name_snapshot: string;
          replaces_certificate_id: string | null;
          revoked_at: string | null;
          revoked_by: string | null;
          revocation_reason: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          course_slug: string;
          certificate_number: string;
          verification_token_hash: string;
          workload_minutes: number;
          final_score?: number | null;
          status?: CertificateStatus;
          issued_at?: string;
          pdf_storage_path: string;
          student_name_snapshot: string;
          course_title_snapshot: string;
          course_content_snapshot: string;
          instructor_name_snapshot: string;
          replaces_certificate_id?: string | null;
        };
        /* Só a revogação muda uma linha (o gatilho do banco recusa o resto). */
        Update: {
          status?: "revoked";
          revoked_at?: string;
          revoked_by?: string | null;
          revocation_reason?: string;
        };
        Relationships: [];
      };
      assessments: {
        Row: {
          id: string;
          course_slug: string;
          kind: AssessmentKind;
          module_number: number | null;
          /** Só em quiz de aula (ex.: M01_A02). */
          lesson_code: string | null;
          title: string;
          instructions: string;
          passing_score_percent: number;
          max_attempts: number | null;
          estimated_minutes: number | null;
          is_required: boolean;
          is_published: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          course_slug: string;
          kind: AssessmentKind;
          module_number?: number | null;
          lesson_code?: string | null;
          title: string;
          instructions?: string;
          passing_score_percent: number;
          max_attempts?: number | null;
          estimated_minutes?: number | null;
          is_required?: boolean;
          is_published?: boolean;
        };
        Update: {
          title?: string;
          instructions?: string;
          module_number?: number | null;
          lesson_code?: string | null;
          passing_score_percent?: number;
          max_attempts?: number | null;
          estimated_minutes?: number | null;
          is_required?: boolean;
          is_published?: boolean;
        };
        Relationships: [];
      };
      assessment_questions: {
        Row: {
          id: string;
          assessment_id: string;
          position: number;
          prompt: string;
          options: AssessmentOption[];
          correct_option_id: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          assessment_id: string;
          position?: number;
          prompt: string;
          options: AssessmentOption[];
          correct_option_id: string;
        };
        Update: {
          position?: number;
          prompt?: string;
          options?: AssessmentOption[];
          correct_option_id?: string;
        };
        Relationships: [];
      };
      assessment_attempts: {
        Row: {
          id: string;
          user_id: string;
          assessment_id: string;
          answers: Record<string, string>;
          correct_count: number;
          question_count: number;
          score_percent: number;
          passed: boolean;
          submitted_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          assessment_id: string;
          answers: Record<string, string>;
          correct_count: number;
          question_count: number;
          score_percent: number;
          passed: boolean;
        };
        /* Tentativa não se altera. */
        Update: { [_ in never]: never };
        Relationships: [];
      };
      /* supabase/migrations/20261223000000_calcom_demands.sql */
      calcom_bookings: {
        Row: {
          id: string;
          booking_uid: string;
          cal_booking_id: number | null;
          event_type_id: number | null;
          event_type_slug: string;
          event_title: string;
          cal_status: string;
          triage_status: CalcomTriageStatus;
          priority: CalcomPriority;
          start_time: string;
          end_time: string;
          duration_minutes: number;
          attendee_name: string;
          attendee_email: string;
          attendee_phone: string;
          attendee_timezone: string;
          organizer_name: string;
          organizer_email: string;
          location: string;
          meeting_url: string;
          assigned_to: string;
          internal_notes: string;
          cancellation_reason: string;
          rescheduled_from_uid: string | null;
          responses: Json;
          raw_payload: Json;
          lead_id: string | null;
          source: CalcomSource;
          last_synced_at: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          booking_uid: string;
          cal_booking_id?: number | null;
          event_type_id?: number | null;
          event_type_slug?: string;
          event_title?: string;
          cal_status?: string;
          triage_status?: CalcomTriageStatus;
          priority?: CalcomPriority;
          start_time: string;
          end_time: string;
          duration_minutes?: number;
          attendee_name?: string;
          attendee_email?: string;
          attendee_phone?: string;
          attendee_timezone?: string;
          organizer_name?: string;
          organizer_email?: string;
          location?: string;
          meeting_url?: string;
          assigned_to?: string;
          internal_notes?: string;
          cancellation_reason?: string;
          rescheduled_from_uid?: string | null;
          responses?: Json;
          raw_payload?: Json;
          lead_id?: string | null;
          source?: CalcomSource;
          last_synced_at?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          booking_uid?: string;
          cal_booking_id?: number | null;
          event_type_id?: number | null;
          event_type_slug?: string;
          event_title?: string;
          cal_status?: string;
          triage_status?: CalcomTriageStatus;
          priority?: CalcomPriority;
          start_time?: string;
          end_time?: string;
          duration_minutes?: number;
          attendee_name?: string;
          attendee_email?: string;
          attendee_phone?: string;
          attendee_timezone?: string;
          organizer_name?: string;
          organizer_email?: string;
          location?: string;
          meeting_url?: string;
          assigned_to?: string;
          internal_notes?: string;
          cancellation_reason?: string;
          rescheduled_from_uid?: string | null;
          responses?: Json;
          raw_payload?: Json;
          lead_id?: string | null;
          source?: CalcomSource;
          last_synced_at?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      calcom_webhook_events: {
        Row: {
          id: number;
          booking_uid: string;
          trigger_event: string;
          payload: Json;
          received_at: string;
          processed_at: string | null;
          error: string | null;
        };
        Insert: {
          id?: never;
          booking_uid?: string;
          trigger_event: string;
          payload?: Json;
          received_at?: string;
          processed_at?: string | null;
          error?: string | null;
        };
        Update: {
          id?: never;
          booking_uid?: string;
          trigger_event?: string;
          payload?: Json;
          received_at?: string;
          processed_at?: string | null;
          error?: string | null;
        };
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      reserve_certificate_number: { Args: Record<string, never>; Returns: number };
      revoke_auth_sessions: { Args: { p_user_id: string; p_session_id?: string }; Returns: number };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
