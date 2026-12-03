import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import type { Database } from '../types/database'

type StudentAccountDatabase = {
  public: {
    Tables: Record<string, never>
    Views: Record<string, never>
    Functions: Pick<Database['public']['Functions'],
      'student_account_status' | 'get_my_student_account' | 'update_my_student_account'>
  }
}

export const studentAccountClient = supabase as unknown as SupabaseClient<StudentAccountDatabase> | null
