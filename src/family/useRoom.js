import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../supabaseClient'

const local = import.meta.env.DEV && import.meta.env.VITE_FAMILY_BACKEND !== 'supabase'
const query = new URLSearchParams(location.search)
export const invitation = /^\d{6}$/.test(query.get('family')) ? query.get('family') : ''
export const inviteLink = (code) => location.origin + location.pathname + '?family=' + code

function newToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join(
    '',
  )
}
async function request(body) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 10000)
  try {
    if (local) {
      const result = await fetch('/api/family-game', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      })
      return await result.json()
    }
    const { data, error } = await supabase.functions.invoke('family-game', {
      body,
      signal: controller.signal,
    })
    if (error) throw error
    return data
  } finally {
    clearTimeout(timer)
  }
}

export function useRoom() {
  const [room, setRoom] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [offline, setOffline] = useState(false)
  const [clock, setClock] = useState(0)
  const current = useRef(null)
  const offset = useRef(0)
  const channel = useRef(null)
  const lock = useRef(false)
  const syncing = useRef(false)
  const session = useRef(null)

  const forget = useCallback(() => {
    const key = 'farm-' + session.current?.code
    sessionStorage.removeItem(key)
    if (localStorage.getItem(key) === session.current?.token) localStorage.removeItem(key)
    session.current = null
    current.current = null
    setRoom(null)
    setOffline(false)
    history.replaceState(null, '', '?family')
  }, [])

  const send = useCallback(
    async (action, fields = {}) => {
      const sync = action === 'sync'
      if (sync ? syncing.current || lock.current || !session.current : lock.current) return
      if (action === 'join' || action === 'create') {
        session.current = { code: fields.code, token: newToken() }
      }
      const sessionAtStart = session.current
      if (sync) syncing.current = true
      else {
        lock.current = true
        setBusy(true)
        setError('')
      }
      try {
        const body = { ...fields, ...sessionAtStart, version: current.current?.version, action }
        const { data, error, changed } = await request(body)
        if (sessionAtStart !== session.current) return
        setOffline(false)
        if (error) {
          if (error === 'คุณไม่ได้อยู่ในห้องนี้แล้ว' || error.startsWith('ไม่พบห้อง')) forget()
          setError(error)
          return false
        }
        if (changed && channel.current) {
          // Only signal that the server has a new state. Never broadcast a hand or token.
          void channel.current.send({ type: 'broadcast', event: 'refresh', payload: {} }).catch(() => {})
        }
        if (action === 'leave') {
          forget()
          return true
        }
        if (
          !data ||
          (current.current &&
            (data.version < current.current.version ||
              (data.version === current.current.version && data.now < current.current.now)))
        )
          return
        if (!current.current) {
          sessionAtStart.code = data.code
          sessionStorage.setItem('farm-' + data.code, sessionAtStart.token)
          localStorage.setItem('farm-' + data.code, sessionAtStart.token)
          history.replaceState(null, '', inviteLink(data.code))
        }
        offset.current = data.now - Date.now()
        setClock(data.now)
        current.current = data
        setRoom(data)
        return true
      } catch {
        if (sessionAtStart === session.current) {
          if (current.current) setOffline(true)
          else setError('ติดต่อเซิร์ฟเวอร์ไม่ได้ ลองใหม่อีกครั้ง')
        }
      } finally {
        if (sync) syncing.current = false
        else {
          lock.current = false
          setBusy(false)
        }
      }
    },
    [forget],
  )

  useEffect(() => {
    const token =
      invitation &&
      (sessionStorage.getItem('farm-' + invitation) || localStorage.getItem('farm-' + invitation))
    if (token && !session.current) {
      session.current = { code: invitation, token }
      void send('sync')
    }
  }, [send])

  const topic = room?.channel
  useEffect(() => {
    if (!topic) return
    const refresh = () => void send('sync')
    if (!local) {
      channel.current = supabase
        .channel('family-' + topic)
        .on('broadcast', { event: 'refresh' }, refresh)
        .subscribe()
    }
    const poll = setInterval(refresh, local ? 750 : 5000)
    const ticker = setInterval(() => setClock(Date.now() + offset.current), 200)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(poll)
      clearInterval(ticker)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
      if (channel.current) void supabase.removeChannel(channel.current)
      channel.current = null
    }
  }, [topic, send])

  const deadline = Math.min(room?.until || Infinity, room?.end || Infinity)
  useEffect(() => {
    if (!Number.isFinite(deadline)) return
    const id = setTimeout(() => void send('sync'), Math.max(0, deadline - Date.now() - offset.current + 70))
    return () => clearTimeout(id)
  }, [deadline, send])

  useEffect(() => {
    if (!error) return
    const id = setTimeout(() => setError(''), 4200)
    return () => clearTimeout(id)
  }, [error])
  return { room, busy, send, clock, error, setError, offline, forget }
}
