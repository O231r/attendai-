/**
 * Typed database schema (hand-written mirror of supabase/migrations).
 * Normally generated with `supabase gen types typescript --project-id <id> > lib/supabase/types.ts`
 * (bug #12). Regenerate after changing migrations and replace this file.
 */

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: {
      companies: {
        Row: {
          id: string;
          name: string;
          name_ar: string | null;
          cr_number: string | null;
          logo_url: string | null;
          timezone: string;
          weekend_days: number[] | null;
          settings: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          name_ar?: string | null;
          cr_number?: string | null;
          logo_url?: string | null;
          timezone?: string;
          weekend_days?: number[] | null;
          settings?: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          name_ar?: string | null;
          cr_number?: string | null;
          logo_url?: string | null;
          timezone?: string;
          weekend_days?: number[] | null;
          settings?: Json;
          created_at?: string;
        };
      };
      employees: {
        Row: {
          id: string;
          company_id: string | null;
          full_name: string | null;
          full_name_ar: string | null;
          email: string | null;
          phone: string | null;
          role: 'owner' | 'manager' | 'employee';
          department: string | null;
          position: string | null;
          nationality: string | null;
          national_id_iqama: string | null;
          hire_date: string | null;
          status: 'active' | 'inactive' | 'terminated';
          leave_balance: number | null;
          base_salary: number | null;
          housing_allowance: number | null;
          transport_allowance: number | null;
          other_allowance: number | null;
          manager_id: string | null;
          avatar_url: string | null;
          whatsapp_opt_out: boolean;
          created_at: string;
        };
        Insert: {
          id: string;
          company_id?: string | null;
          full_name?: string | null;
          full_name_ar?: string | null;
          email?: string | null;
          phone?: string | null;
          role?: 'owner' | 'manager' | 'employee';
          department?: string | null;
          position?: string | null;
          nationality?: string | null;
          national_id_iqama?: string | null;
          hire_date?: string | null;
          status?: 'active' | 'inactive' | 'terminated';
          leave_balance?: number | null;
          base_salary?: number | null;
          housing_allowance?: number | null;
          transport_allowance?: number | null;
          other_allowance?: number | null;
          manager_id?: string | null;
          avatar_url?: string | null;
          whatsapp_opt_out?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          company_id?: string | null;
          full_name?: string | null;
          full_name_ar?: string | null;
          email?: string | null;
          phone?: string | null;
          role?: 'owner' | 'manager' | 'employee';
          department?: string | null;
          position?: string | null;
          nationality?: string | null;
          national_id_iqama?: string | null;
          hire_date?: string | null;
          status?: 'active' | 'inactive' | 'terminated';
          leave_balance?: number | null;
          base_salary?: number | null;
          housing_allowance?: number | null;
          transport_allowance?: number | null;
          other_allowance?: number | null;
          manager_id?: string | null;
          avatar_url?: string | null;
          whatsapp_opt_out?: boolean;
          created_at?: string;
        };
      };
      branches: {
        Row: {
          id: string;
          company_id: string;
          name: string;
          lat: number;
          lng: number;
          radius_m: number;
          qr_secret: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          name: string;
          lat: number;
          lng: number;
          radius_m?: number;
          qr_secret?: string;
        };
        Update: {
          id?: string;
          company_id?: string;
          name?: string;
          lat?: number;
          lng?: number;
          radius_m?: number;
          qr_secret?: string;
        };
      };
      shifts: {
        Row: {
          id: string;
          company_id: string;
          name: string;
          start_time: string;
          end_time: string;
          grace_minutes: number;
          crosses_midnight: boolean;
        };
        Insert: {
          id?: string;
          company_id: string;
          name: string;
          start_time: string;
          end_time: string;
          grace_minutes?: number;
          crosses_midnight?: boolean;
        };
        Update: {
          id?: string;
          company_id?: string;
          name?: string;
          start_time?: string;
          end_time?: string;
          grace_minutes?: number;
          crosses_midnight?: boolean;
        };
      };
      shift_assignments: {
        Row: {
          id: string;
          company_id: string;
          employee_id: string;
          shift_id: string;
          branch_id: string | null;
          work_date: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          employee_id: string;
          shift_id: string;
          branch_id?: string | null;
          work_date: string;
        };
        Update: {
          id?: string;
          company_id?: string;
          employee_id?: string;
          shift_id?: string;
          branch_id?: string | null;
          work_date?: string;
        };
      };
      attendance_logs: {
        Row: {
          id: string;
          company_id: string;
          employee_id: string;
          work_date: string;
          check_in_at: string | null;
          check_out_at: string | null;
          method: 'gps' | 'qr' | 'biometric' | 'manual' | null;
          lat: number | null;
          lng: number | null;
          accuracy_m: number | null;
          distance_m: number | null;
          status: 'present' | 'late' | 'absent' | 'leave' | 'holiday' | null;
          late_minutes: number | null;
          worked_minutes: number | null;
          notes: string | null;
        };
        Insert: {
          id?: string;
          company_id: string;
          employee_id: string;
          work_date: string;
          check_in_at?: string | null;
          check_out_at?: string | null;
          method?: 'gps' | 'qr' | 'biometric' | 'manual' | null;
          lat?: number | null;
          lng?: number | null;
          accuracy_m?: number | null;
          distance_m?: number | null;
          status?: 'present' | 'late' | 'absent' | 'leave' | 'holiday' | null;
          late_minutes?: number | null;
          worked_minutes?: number | null;
          notes?: string | null;
        };
        Update: {
          id?: string;
          company_id?: string;
          employee_id?: string;
          work_date?: string;
          check_in_at?: string | null;
          check_out_at?: string | null;
          method?: 'gps' | 'qr' | 'biometric' | 'manual' | null;
          lat?: number | null;
          lng?: number | null;
          accuracy_m?: number | null;
          distance_m?: number | null;
          status?: 'present' | 'late' | 'absent' | 'leave' | 'holiday' | null;
          late_minutes?: number | null;
          worked_minutes?: number | null;
          notes?: string | null;
        };
      };
      breaks: {
        Row: {
          id: string;
          company_id: string;
          employee_id: string;
          work_date: string;
          started_at: string;
          ended_at: string | null;
        };
        Insert: {
          id?: string;
          company_id: string;
          employee_id: string;
          work_date: string;
          started_at: string;
          ended_at?: string | null;
        };
        Update: {
          id?: string;
          company_id?: string;
          employee_id?: string;
          work_date?: string;
          started_at?: string;
          ended_at?: string | null;
        };
      };
      leave_requests: {
        Row: {
          id: string;
          company_id: string;
          employee_id: string;
          type:
            | 'annual'
            | 'sick'
            | 'unpaid'
            | 'marriage'
            | 'bereavement'
            | 'maternity'
            | 'hajj'
            | 'exam'
            | 'other';
          start_date: string;
          end_date: string;
          days: number;
          reason: string | null;
          attachment_url: string | null;
          status: 'pending' | 'approved' | 'rejected' | 'cancelled';
          decided_by: string | null;
          decided_at: string | null;
          decision_note: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          employee_id: string;
          type:
            | 'annual'
            | 'sick'
            | 'unpaid'
            | 'marriage'
            | 'bereavement'
            | 'maternity'
            | 'hajj'
            | 'exam'
            | 'other';
          start_date: string;
          end_date: string;
          days: number;
          reason?: string | null;
          attachment_url?: string | null;
          status?: 'pending' | 'approved' | 'rejected' | 'cancelled';
          decided_by?: string | null;
          decided_at?: string | null;
          decision_note?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          company_id?: string;
          employee_id?: string;
          type?:
            | 'annual'
            | 'sick'
            | 'unpaid'
            | 'marriage'
            | 'bereavement'
            | 'maternity'
            | 'hajj'
            | 'exam'
            | 'other';
          start_date?: string;
          end_date?: string;
          days?: number;
          reason?: string | null;
          attachment_url?: string | null;
          status?: 'pending' | 'approved' | 'rejected' | 'cancelled';
          decided_by?: string | null;
          decided_at?: string | null;
          decision_note?: string | null;
          created_at?: string;
        };
      };
      contracts: {
        Row: {
          id: string;
          company_id: string;
          employee_id: string;
          type: 'fixed' | 'indefinite';
          start_date: string;
          end_date: string | null;
          probation_days: number | null;
          document_url: string | null;
          status: 'active' | 'expiring' | 'expired' | 'terminated';
          renewal_notified_at: string | null;
        };
        Insert: {
          id?: string;
          company_id: string;
          employee_id: string;
          type: 'fixed' | 'indefinite';
          start_date: string;
          end_date?: string | null;
          probation_days?: number | null;
          document_url?: string | null;
          status?: 'active' | 'expiring' | 'expired' | 'terminated';
          renewal_notified_at?: string | null;
        };
        Update: {
          id?: string;
          company_id?: string;
          employee_id?: string;
          type?: 'fixed' | 'indefinite';
          start_date?: string;
          end_date?: string | null;
          probation_days?: number | null;
          document_url?: string | null;
          status?: 'active' | 'expiring' | 'expired' | 'terminated';
          renewal_notified_at?: string | null;
        };
      };
      payslips: {
        Row: {
          id: string;
          company_id: string;
          employee_id: string;
          period_month: string;
          base: number | null;
          allowances: number | null;
          overtime: number | null;
          deductions: number | null;
          gosi_employee: number | null;
          net: number | null;
          present_days: number;
          absent_days: number;
          unpaid_leave_days: number;
          overtime_hours: number;
          status: 'draft' | 'approved' | 'paid' | null;
          paid_at: string | null;
        };
        Insert: {
          id?: string;
          company_id: string;
          employee_id: string;
          period_month: string;
          base?: number | null;
          allowances?: number | null;
          overtime?: number | null;
          deductions?: number | null;
          gosi_employee?: number | null;
          net?: number | null;
          present_days?: number;
          absent_days?: number;
          unpaid_leave_days?: number;
          overtime_hours?: number;
          status?: 'draft' | 'approved' | 'paid' | null;
          paid_at?: string | null;
        };
        Update: {
          id?: string;
          company_id?: string;
          employee_id?: string;
          period_month?: string;
          base?: number | null;
          allowances?: number | null;
          overtime?: number | null;
          deductions?: number | null;
          gosi_employee?: number | null;
          net?: number | null;
          present_days?: number;
          absent_days?: number;
          unpaid_leave_days?: number;
          overtime_hours?: number;
          status?: 'draft' | 'approved' | 'paid' | null;
          paid_at?: string | null;
        };
      };
      finance_bills: {
        Row: {
          id: string;
          company_id: string;
          title: string;
          category: string | null;
          amount: number;
          due_date: string | null;
          status: 'unpaid' | 'paid' | 'overdue' | null;
          paid_at: string | null;
        };
        Insert: {
          id?: string;
          company_id: string;
          title: string;
          category?: string | null;
          amount: number;
          due_date?: string | null;
          status?: 'unpaid' | 'paid' | 'overdue' | null;
          paid_at?: string | null;
        };
        Update: {
          id?: string;
          company_id?: string;
          title?: string;
          category?: string | null;
          amount?: number;
          due_date?: string | null;
          status?: 'unpaid' | 'paid' | 'overdue' | null;
          paid_at?: string | null;
        };
      };
      notifications: {
        Row: {
          id: string;
          company_id: string;
          employee_id: string | null;
          channel: 'in_app' | 'whatsapp' | 'email' | null;
          kind: string | null;
          title: string | null;
          body: string | null;
          dedupe_key: string | null;
          delivery_error: string | null;
          read_at: string | null;
          sent_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          employee_id?: string | null;
          channel?: 'in_app' | 'whatsapp' | 'email' | null;
          kind?: string | null;
          title?: string | null;
          body?: string | null;
          dedupe_key?: string | null;
          delivery_error?: string | null;
          read_at?: string | null;
          sent_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          company_id?: string;
          employee_id?: string | null;
          channel?: 'in_app' | 'whatsapp' | 'email' | null;
          kind?: string | null;
          title?: string | null;
          body?: string | null;
          dedupe_key?: string | null;
          delivery_error?: string | null;
          read_at?: string | null;
          sent_at?: string | null;
          created_at?: string;
        };
      };
      audit_log: {
        Row: {
          id: number;
          company_id: string | null;
          actor_id: string | null;
          action: string | null;
          entity: string | null;
          entity_id: string | null;
          meta: Json | null;
          created_at: string;
        };
        Insert: {
          id?: never;
          company_id?: string | null;
          actor_id?: string | null;
          action?: string | null;
          entity?: string | null;
          entity_id?: string | null;
          meta?: Json | null;
          created_at?: string;
        };
        Update: {
          id?: never;
          company_id?: string | null;
          actor_id?: string | null;
          action?: string | null;
          entity?: string | null;
          entity_id?: string | null;
          meta?: Json | null;
          created_at?: string;
        };
      };
      ai_flags: {
        Row: {
          id: string;
          company_id: string;
          employee_id: string | null;
          feature_code: 'F1' | 'F2' | 'F3' | 'F4' | 'F5' | 'F6' | 'F7' | 'F8';
          flag_type: string;
          severity: 'low' | 'medium' | 'high';
          reason_text: string;
          evidence_json: Json;
          status: 'open' | 'reviewed' | 'dismissed' | 'confirmed';
          reviewed_by: string | null;
          reviewed_at: string | null;
          reviewer_note: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          employee_id?: string | null;
          feature_code: 'F1' | 'F2' | 'F3' | 'F4' | 'F5' | 'F6' | 'F7' | 'F8';
          flag_type: string;
          severity?: 'low' | 'medium' | 'high';
          reason_text: string;
          evidence_json?: Json;
          status?: 'open' | 'reviewed' | 'dismissed' | 'confirmed';
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          reviewer_note?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          company_id?: string;
          employee_id?: string | null;
          feature_code?: 'F1' | 'F2' | 'F3' | 'F4' | 'F5' | 'F6' | 'F7' | 'F8';
          flag_type?: string;
          severity?: 'low' | 'medium' | 'high';
          reason_text?: string;
          evidence_json?: Json;
          status?: 'open' | 'reviewed' | 'dismissed' | 'confirmed';
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          reviewer_note?: string | null;
          created_at?: string;
        };
      };
      ai_settings: {
        Row: {
          company_id: string;
          feature_code: 'F1' | 'F2' | 'F3' | 'F4' | 'F5' | 'F6' | 'F7' | 'F8';
          enabled: boolean;
          thresholds_json: Json;
          model_name: string;
          language_default: 'ar' | 'en';
          updated_at: string;
        };
        Insert: {
          company_id: string;
          feature_code: 'F1' | 'F2' | 'F3' | 'F4' | 'F5' | 'F6' | 'F7' | 'F8';
          enabled?: boolean;
          thresholds_json?: Json;
          model_name?: string;
          language_default?: 'ar' | 'en';
          updated_at?: string;
        };
        Update: {
          company_id?: string;
          feature_code?: 'F1' | 'F2' | 'F3' | 'F4' | 'F5' | 'F6' | 'F7' | 'F8';
          enabled?: boolean;
          thresholds_json?: Json;
          model_name?: string;
          language_default?: 'ar' | 'en';
          updated_at?: string;
        };
      };
      accounts: {
        Row: {
          id: string;
          company_id: string;
          code: string;
          name_en: string;
          name_ar: string;
          kind: 'asset' | 'liability' | 'expense';
        };
        Insert: {
          id?: string;
          company_id: string;
          code: string;
          name_en: string;
          name_ar: string;
          kind: 'asset' | 'liability' | 'expense';
        };
        Update: {
          id?: string;
          company_id?: string;
          code?: string;
          name_en?: string;
          name_ar?: string;
          kind?: 'asset' | 'liability' | 'expense';
        };
      };
      journal_entries: {
        Row: {
          id: string;
          company_id: string;
          occurred_on: string;
          source: 'payroll_accrual' | 'payroll_payment';
          source_id: string;
          memo: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          occurred_on: string;
          source: 'payroll_accrual' | 'payroll_payment';
          source_id: string;
          memo: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          company_id?: string;
          occurred_on?: string;
          source?: 'payroll_accrual' | 'payroll_payment';
          source_id?: string;
          memo?: string;
          created_at?: string;
        };
      };
      journal_lines: {
        Row: {
          id: string;
          entry_id: string;
          account_code: string;
          debit: number;
          credit: number;
        };
        Insert: {
          id?: string;
          entry_id: string;
          account_code: string;
          debit?: number;
          credit?: number;
        };
        Update: {
          id?: string;
          entry_id?: string;
          account_code?: string;
          debit?: number;
          credit?: number;
        };
      };
      ai_audit_log: {
        Row: {
          id: string;
          company_id: string;
          occurred_at: string;
          feature_code: 'F1' | 'F2' | 'F3' | 'F4' | 'F5' | 'F6' | 'F7' | 'F8';
          user_id: string | null;
          role: string | null;
          input_summary: string | null;
          output_summary: string | null;
          model_used: string | null;
          latency_ms: number | null;
          cost_estimate: number | null;
          status: 'ok' | 'error' | 'fallback';
        };
        Insert: {
          id?: string;
          company_id: string;
          occurred_at?: string;
          feature_code: 'F1' | 'F2' | 'F3' | 'F4' | 'F5' | 'F6' | 'F7' | 'F8';
          user_id?: string | null;
          role?: string | null;
          input_summary?: string | null;
          output_summary?: string | null;
          model_used?: string | null;
          latency_ms?: number | null;
          cost_estimate?: number | null;
          status?: 'ok' | 'error' | 'fallback';
        };
        Update: {
          id?: string;
          company_id?: string;
          occurred_at?: string;
          feature_code?: 'F1' | 'F2' | 'F3' | 'F4' | 'F5' | 'F6' | 'F7' | 'F8';
          user_id?: string | null;
          role?: string | null;
          input_summary?: string | null;
          output_summary?: string | null;
          model_used?: string | null;
          latency_ms?: number | null;
          cost_estimate?: number | null;
          status?: 'ok' | 'error' | 'fallback';
        };
      };
    };
    Functions: {
      check_in: {
        Args: {
          p_lat: number;
          p_lng: number;
          p_accuracy_m: number;
          p_method: string;
          p_branch_id?: string | null;
        };
        Returns: Database['public']['Tables']['attendance_logs']['Row'];
      };
      check_out: {
        Args: {
          p_lat: number;
          p_lng: number;
          p_accuracy_m: number;
          p_method: string;
          p_branch_id?: string | null;
        };
        Returns: Database['public']['Tables']['attendance_logs']['Row'];
      };
      start_break: {
        Args: Record<string, never>;
        Returns: Database['public']['Tables']['breaks']['Row'];
      };
      end_break: {
        Args: Record<string, never>;
        Returns: Database['public']['Tables']['breaks']['Row'];
      };
      decide_leave: {
        Args: {
          p_id: string;
          p_approve: boolean;
          p_note?: string | null;
        };
        Returns: Database['public']['Tables']['leave_requests']['Row'];
      };
      save_payroll_draft: {
        Args: {
          p_period: string;
          p_rows: Json;
        };
        Returns: number;
      };
      set_payslip_status: {
        Args: {
          p_id: string;
          p_status: string;
        };
        Returns: undefined;
      };
      approve_payroll: {
        Args: { p_period: string };
        Returns: number;
      };
      pay_payroll: {
        Args: { p_period: string };
        Returns: number;
      };
      current_company_id: {
        Args: Record<string, never>;
        Returns: string | null;
      };
      is_manager: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      handle_new_user: {
        Args: Record<string, never>;
        Returns: undefined;
      };
    };
  };
}

export type Company = Database['public']['Tables']['companies']['Row'];
export type Employee = Database['public']['Tables']['employees']['Row'];
export type Branch = Database['public']['Tables']['branches']['Row'];
export type Shift = Database['public']['Tables']['shifts']['Row'];
export type ShiftAssignment = Database['public']['Tables']['shift_assignments']['Row'];
export type AttendanceLog = Database['public']['Tables']['attendance_logs']['Row'];
export type BreakRow = Database['public']['Tables']['breaks']['Row'];
export type LeaveRequest = Database['public']['Tables']['leave_requests']['Row'];
export type Contract = Database['public']['Tables']['contracts']['Row'];
export type Payslip = Database['public']['Tables']['payslips']['Row'];
export type Bill = Database['public']['Tables']['finance_bills']['Row'];
export type NotificationRow = Database['public']['Tables']['notifications']['Row'];
export type AiFlagRow = Database['public']['Tables']['ai_flags']['Row'];
export type AiSettingRow = Database['public']['Tables']['ai_settings']['Row'];
export type AiAuditRow = Database['public']['Tables']['ai_audit_log']['Row'];
export type AccountRow = Database['public']['Tables']['accounts']['Row'];
export type JournalEntryRow = Database['public']['Tables']['journal_entries']['Row'];
export type JournalLineRow = Database['public']['Tables']['journal_lines']['Row'];
