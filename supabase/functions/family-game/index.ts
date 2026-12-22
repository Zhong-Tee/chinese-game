import { createClient } from 'npm:@supabase/supabase-js@2.89.0'
import { serve } from './service.js'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
})
const rooms = () => db.from('family_game_rooms')
const store = {
  async get(code: string) {
    const { data, error } = await rooms().select('*').eq('code', code).maybeSingle()
    if (error) throw error
    return data
  },
  async cleanup(now: number) {
    const { error } = await rooms().delete().lt('expires', now)
    if (error) throw error
  },
  async commit(row: { code: string; state: { players: unknown[] } }, revision: number) {
    const query = !revision
      ? rooms().insert(row)
      : (row.state.players.length ? rooms().update(row) : rooms().delete())
          .eq('code', row.code)
          .eq('revision', revision)
    const { data, error } = await query.select('code')
    if (error?.code === '23505') return false
    if (error) throw error
    return Boolean(data?.length)
  },
}

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Cache-Control': 'no-store',
}
Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers })
  if (request.method !== 'POST') return new Response(null, { headers, status: 405 })
  if (Number(request.headers.get('content-length')) > 8192)
    return new Response(null, { headers, status: 413 })
  return Response.json(await serve(store, await request.text()), { headers })
})
