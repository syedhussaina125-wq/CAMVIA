import { createClient } from 'npm:@supabase/supabase-js@2'
import { studentAuthPassword, studentSignInEmail } from '../_shared/studentSignIn.ts'

function generateStudentPin(): string {
  const value = new Uint32Array(1)
  do {
    crypto.getRandomValues(value)
  } while (value[0] >= 4_293_900_000)
  return String(100_000 + value[0] % 900_000)
}

Deno.serve(async (request: Request) => {
  const siteUrl = (Deno.env.get('SITE_URL') || 'https://camvia.elvaveo.com').replace(/\/+$/, '')
  const origin = request.headers.get('Origin')
  const allowedOrigin = Deno.env.get('ALLOWED_ORIGIN')
  const isAllowedOrigin = origin && (
    origin === siteUrl ||
    origin === allowedOrigin ||
    /^http:\/\/(localhost|127[.]0[.]0[.]1):[0-9]+$/.test(origin)
  )
  const headers = {
    'Access-Control-Allow-Origin': isAllowedOrigin ? origin : siteUrl,
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  }
  const respond = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers })

  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (request.method !== 'POST') return respond(405, { error: 'Method not allowed.' })
  const token = request.headers.get('Authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token) return respond(401, { error: 'Sign in to create a student account.' })

  const url = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !anonKey || !serviceKey || !/^https?:\/\/[^/]+$/.test(siteUrl)) {
    return respond(500, { error: 'Student account creation is unavailable.' })
  }

  const auth = { autoRefreshToken: false, persistSession: false }
  const caller = createClient(url, anonKey, {
    auth,
    global: { headers: { Authorization: `Bearer ${token}` } },
  })
  const { data: { user }, error: authError } = await caller.auth.getUser(token)
  if (authError || !user) return respond(401, { error: 'Your session could not be verified.' })

  const body = await request.json().catch(() => null)
  const studentId = body?.studentId
  if (typeof studentId !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(studentId)) {
    return respond(400, { error: 'A valid student record is required.' })
  }

  const resetPassword = body?.action === 'reset-password'
  const lookup = () => caller.rpc('get_student_account_sign_in', { target_student_id: studentId })
  const { data: account, error: scopeError } = await lookup()
  if (scopeError) return respond(500, { error: 'Account permissions could not be checked.' })
  if (!account) return respond(403, { error: 'You cannot manage this student account.' })

  const signInId = account.studentCode
  if (typeof signInId !== 'string' || !signInId || signInId.includes('@')) {
    return respond(409, { error: 'Set a valid student ID on the student record before assigning sign-in.' })
  }
  const email = await studentSignInEmail(signInId)
  const service = createClient(url, serviceKey, { auth })

  if (account.userId) {
    if (!resetPassword && account.authEmail === email) return respond(200, { signInId })

    const password = resetPassword ? generateStudentPin() : undefined
    const { error } = await service.auth.admin.updateUserById(account.userId, {
      ...(account.authEmail === email ? {} : { email, email_confirm: true }),
      ...(password === undefined ? {} : { password: studentAuthPassword(password) }),
    })
    if (error?.code === 'email_exists') {
      return respond(409, { error: 'This student ID is already used for another student sign-in.' })
    }
    if (error) return respond(500, { error: 'The student sign-in could not be updated. Try again.' })
    return respond(200, { signInId, password })
  }

  if (resetPassword) return respond(404, { error: 'This student does not have a sign-in account.' })
  const password = generateStudentPin()
  const { error: createError } = await service.auth.admin.createUser({
    email,
    password: studentAuthPassword(password),
    email_confirm: true,
    app_metadata: {
      camvia_account_type: 'student',
      camvia_student_id: studentId,
      camvia_created_by: user.id,
    },
  })
  if (createError) {
    const { data: existing } = await lookup()
    if (existing?.authEmail === email) return respond(200, { signInId })
    if (createError.code === 'email_exists' || createError.code === 'user_already_exists') {
      return respond(409, { error: 'This student ID is already used for another student sign-in.' })
    }
    return respond(500, { error: 'The student account could not be assigned. Try again.' })
  }

  return respond(201, { signInId, password })
})
