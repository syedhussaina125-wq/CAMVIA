// @ts-nocheck
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function generateStudentPin(): string {
  const bytes = new Uint32Array(1)
  crypto.getRandomValues(bytes)
  return String(100000 + (bytes[0] % 900000))
}

function studentAuthPassword(pin: string): string {
  return `Camvia#${pin}!`
}

function studentSignInEmail(studentCode: string): string {
  const normalized = studentCode.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '-')
  return `${normalized}@students.camvia.invalid`
}

const MAX_BATCH = 50
const CONCURRENCY = 10

type StudentResult = {
  studentId: string
  status: 'created' | 'already_exists' | 'failed'
  signInId?: string
  password?: string
  error?: string
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  const respond = (status: number, body: Record<string, unknown>) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })

  const url = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !anonKey || !serviceKey) {
    return respond(500, { error: 'Student account service is not configured.' })
  }

  const header = req.headers.get('Authorization')
  if (!header?.startsWith('Bearer ')) {
    return respond(401, { error: 'Sign in required.' })
  }

  const caller = createClient(url, anonKey, {
    global: { headers: { Authorization: header } },
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: { user }, error: userError } = await caller.auth.getUser()
  if (userError || !user) return respond(401, { error: 'Invalid session.' })

  const body = await req.json().catch(() => null) as { studentIds?: unknown } | null
  const rawIds = Array.isArray(body?.studentIds) ? body.studentIds : []
  const studentIds = Array.from(
    new Set(rawIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)),
  )

  if (!studentIds.length) {
    return respond(400, { error: 'Provide at least one studentId.' })
  }
  if (studentIds.length > MAX_BATCH) {
    return respond(400, { error: `Maximum batch size is ${MAX_BATCH} students per request.` })
  }

  const service = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  const processOne = async (studentId: string): Promise<StudentResult> => {
    try {
      const { data: allowed, error: allowError } = await service.rpc('can_create_student_account', {
        actor_id: user.id,
        target_student_id: studentId,
      })
      if (allowError || !allowed) {
        return { studentId, status: 'failed', error: 'Not authorized for this student.' }
      }

      const { data: studentRow, error: lookupError } = await service
        .from('students')
        .select('student_code')
        .eq('id', studentId)
        .maybeSingle()
      if (lookupError || !studentRow?.student_code) {
        return { studentId, status: 'failed', error: 'Student record was not found.' }
      }

      const signInId = String(studentRow.student_code).trim()
      if (!signInId) {
        return { studentId, status: 'failed', error: 'Missing valid student ID.' }
      }

      const { data: existingAccount } = await service
        .from('student_accounts')
        .select('user_id')
        .eq('student_id', studentId)
        .maybeSingle()

      const email = studentSignInEmail(signInId)
      if (existingAccount?.user_id) {
        return { studentId, status: 'already_exists', signInId }
      }

      let password = generateStudentPin()
      let { data: createdData, error: createError } = await service.auth.admin.createUser({
        email,
        password: studentAuthPassword(password),
        email_confirm: true,
        app_metadata: {
          camvia_account_type: 'student',
          camvia_student_id: studentId,
          camvia_created_by: user.id,
        },
      })

      if (createError && (createError.code === 'email_exists' || createError.code === 'user_already_exists')) {
        // Check if the existing auth user is an orphan (not linked in student_accounts)
        const { data: orphanUser } = await service.schema('auth').from('users').select('id').eq('email', email).maybeSingle()
        if (orphanUser?.id) {
          const { data: linked } = await service
            .from('student_accounts')
            .select('student_id')
            .eq('user_id', orphanUser.id)
            .maybeSingle()
          if (!linked) {
            await service.auth.admin.deleteUser(orphanUser.id).catch(() => null)
            password = generateStudentPin()
            const retryRes = await service.auth.admin.createUser({
              email,
              password: studentAuthPassword(password),
              email_confirm: true,
              app_metadata: {
                camvia_account_type: 'student',
                camvia_student_id: studentId,
                camvia_created_by: user.id,
              },
            })
            createdData = retryRes.data
            createError = retryRes.error
          }
        }
      }

      if (createError) {
        if (createError.code === 'email_exists' || createError.code === 'user_already_exists') {
          return {
            studentId,
            status: 'failed',
            error: 'This student ID is already used for another student sign-in.',
          }
        }
        return { studentId, status: 'failed', error: createError.message || 'Could not create account.' }
      }

      if (createdData?.user?.id) {
        const { error: mapError } = await service
          .from('student_accounts')
          .upsert({ student_id: studentId, user_id: createdData.user.id }, { onConflict: 'student_id' })
        if (mapError) {
          await service.auth.admin.deleteUser(createdData.user.id).catch(() => null)
          return { studentId, status: 'failed', error: mapError.message || 'Could not link student account.' }
        }
      }

      return { studentId, status: 'created', signInId, password }
    } catch (err) {
      return {
        studentId,
        status: 'failed',
        error: err instanceof Error ? err.message : 'Unexpected error.',
      }
    }
  }

  // Controlled worker pool
  const results: StudentResult[] = new Array(studentIds.length)
  let nextIndex = 0
  const worker = async (): Promise<void> => {
    if (nextIndex >= studentIds.length) return
    const idx = nextIndex++
    results[idx] = await processOne(studentIds[idx])
    await worker()
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, studentIds.length) }, () => worker()))

  return respond(200, { results })
})
