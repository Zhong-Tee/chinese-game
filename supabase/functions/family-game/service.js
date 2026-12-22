import { update, GameError } from './game.js'

export const ttl = 6 * 60 * 60 * 1000

// A storage revision includes heartbeats. The client version only advances on game events.
export async function dispatch(db, req) {
  const creating = req?.action === 'create'
  if (!creating && (typeof req?.code !== 'string' || !/^[0-9]{6}$/.test(req.code))) {
    throw new GameError('กรอกรหัสห้อง 6 หลัก')
  }
  if (creating) await db.cleanup(Date.now())
  for (let attempt = 0; attempt < 12; attempt++) {
    const row = creating ? null : await db.get(req.code)
    const now = Date.now()
    const state = row && row.expires > now ? row.state : null
    const { room, save, changed, data } = update(state, req, now)
    if (save) {
      const revision = row?.revision ?? 0
      const next = { code: room.code, revision: revision + 1, state: room, expires: now + ttl }
      if (!(await db.commit(next, revision))) continue
    }
    return { data, changed }
  }
  throw new GameError('ห้องกำลังอัปเดต ลองอีกครั้ง')
}

export function memoryRooms() {
  const rows = new Map()
  return {
    cleanup(now) {
      for (const [code, row] of rows) if (row.expires <= now) rows.delete(code)
    },
    get: (code) => structuredClone(rows.get(code)),
    commit(row, revision) {
      if ((rows.get(row.code)?.revision ?? 0) !== revision) return false
      if (!row.state.players.length) rows.delete(row.code)
      else rows.set(row.code, structuredClone(row))
      return true
    },
  }
}

export async function serve(db, body) {
  try {
    if (body.length > 8192) throw new GameError('คำขอยาวเกินไป')
    return await dispatch(db, JSON.parse(body))
  } catch (error) {
    if (error instanceof GameError || error instanceof SyntaxError) {
      return { error: error instanceof GameError ? error.message : 'ข้อมูลไม่ถูกต้อง' }
    }
    console.error('family-game store error', error.code)
    return { error: 'เชื่อมต่อห้องไม่ได้ ลองอีกครั้ง' }
  }
}
