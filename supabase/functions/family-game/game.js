import { defaults, ranges, validAvatar } from './options.js'
import { rules } from './rules.js'
export { rules }

export class GameError extends Error {}
function check(ok, message = 'คำสั่งไม่ถูกต้อง') {
  if (!ok) throw new GameError(message)
}

function settings(input = {}) {
  return Object.fromEntries(
    Object.entries(defaults).map(([key, fallback]) => {
      const n = input?.[key] ?? fallback
      const [min, max] = ranges[key]
      check(Number.isInteger(n) && n >= min && n <= max, 'ตั้งค่านอกช่วงที่กำหนด')
      return [key, n]
    }),
  )
}

// The serial distinguishes physically different copies when more than 80 cards are needed.
export function card(id) {
  return { animal: Math.floor(id / 20) % 4, color: Math.floor(id / 5) % 4, number: (id % 5) + 1 }
}

// The first clue only has to meet rules independent of earlier cards.
export function fits(rule, board, id, index = board.length) {
  const [level, , valid, checksPosition] = rules[rule]
  if (index === 0 && level > 2 && !checksPosition) return true
  return valid(
    index ? card(board[index - 1]) : null,
    card(id),
    index >= 2 ? card(board[index - 2]) : null,
    index + 1,
  )
}

function random(n) {
  return Math.floor((crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296) * n)
}
function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = random(i + 1)
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list
}
function pack(room) {
  const start = room.pack++ * 80
  return shuffle(Array.from({ length: 80 }, (_, i) => start + i))
}
function draw(room, n) {
  return Array.from({ length: n }, () => {
    if (!room.deck.length) room.deck = pack(room)
    return room.deck.pop()
  })
}

function profile(req, players, self) {
  const name = typeof req.name === 'string' && req.name.trim()
  check(name && name.length <= 16, 'กรุณาใส่ชื่อเล่นไม่เกิน 16 ตัวอักษร')
  check(validAvatar(req.avatar), 'กรุณาเลือกรูปโปรไฟล์อีกครั้ง')
  check(!players.some((other) => other !== self && other.name === name), 'ชื่อนี้มีคนใช้แล้ว')
  return { name, avatar: req.avatar }
}

function player(req, now, players = []) {
  return {
    ...profile(req, players),
    token: req.token,
    id: crypto.randomUUID(),
    seen: now,
    ready: false,
    hand: [],
  }
}

function reset(room) {
  Object.assign(room, {
    phase: 'lobby',
    active: null,
    board: [],
    deck: [],
    pack: 0,
    rule: null,
    options: [],
    winner: null,
    notice: null,
    unlock: 0,
    until: 0,
    end: 0,
  })
  for (const p of room.players) {
    p.hand = []
    p.ready = p === room.players[0]
  }
}
function next(room) {
  const i = room.players.findIndex((p) => p.id === room.active)
  return room.players[(i + 1) % room.players.length]
}
function turn(room, id, now, notice = null, delay = 0) {
  room.active = id
  room.notice = notice
  room.unlock = now + delay * 1000
  const seconds = room.phase === 'guess' ? room.settings.guess : room.settings.turn
  room.until = seconds ? room.unlock + seconds * 1000 : 0
}
function start(room, now) {
  check(
    room.players.length >= 2 && room.players.every((p) => p.ready),
    'ต้องมีผู้เล่นอย่างน้อย 2 คนและพร้อมทุกคน',
  )
  reset(room)
  const s = room.settings
  const eligible = rules.map((_, i) => i).filter((i) => !s.level || rules[i][0] === s.level)
  room.rule = shuffle(eligible)[0]
  room.phase = 'play'
  // Reserve a legal clue before dealing, even for a full ten-seat table.
  room.deck = pack(room)
  const clue = room.deck.findIndex((id) => fits(room.rule, [], id))
  room.board = room.deck.splice(clue, 1)
  shuffle(room.deck)
  for (const p of room.players) p.hand = draw(room, s.deal)
  turn(room, room.players[random(room.players.length)].id, now, { kind: 'start' }, s.countdown)
  room.end = s.total ? room.unlock + s.total * 60000 : 0
}

function beginGuess(room, id, now, notice = null) {
  const mode = room.settings.decoys
  const others = shuffle(
    rules
      .map((_, i) => i)
      .filter((i) => i !== room.rule && (mode !== 1 || rules[i][0] === rules[room.rule][0])),
  )
  if (mode === 2) {
    const matches = rules.map((_, i) => room.board.every((x, j, b) => fits(i, b, x, j)))
    others.sort((a, b) => Number(matches[a]) - Number(matches[b]))
  }
  room.options = shuffle([room.rule, ...others.slice(0, 2)])
  room.phase = 'guess'
  room.end = 0
  turn(room, id, now, notice, notice ? room.settings.showSwap : 0)
}

function remove(room, p, now) {
  const successor = next(room)
  room.players.splice(room.players.indexOf(p), 1)
  if (!room.players.length) return
  room.players[0].ready = true
  if (room.players.length < 2) reset(room)
  else if (room.active === p.id && room.phase !== 'won') turn(room, successor.id, now)
}

function tick(room, now) {
  const wait = room.settings.reconnect
  if (wait) {
    for (const p of [...room.players]) {
      if (now - p.seen > (wait + 15) * 1000) remove(room, p, now)
    }
  }
  if (room.end && now >= room.end) {
    const first = room.players.reduce((a, b) => (a.hand.length <= b.hand.length ? a : b))
    beginGuess(room, first.id, now)
  } else if (room.until && now >= room.until) {
    turn(room, next(room).id, now, { kind: 'timeout', from: room.active }, room.settings.pause)
  }
}

function action(room, p, req, now) {
  const s = room.settings
  const host = p === room.players[0]
  if (req.action === 'leave') return remove(room, p, now)
  if (req.action === 'profile') {
    check(room.phase === 'lobby', 'แก้ไขโปรไฟล์ได้เฉพาะในห้องรอ')
    Object.assign(p, profile(req, room.players, p))
    return
  }
  // Multiple guests can confirm readiness at the same time. A settings
  // change invalidates every previous confirmation, even on a slow client.
  if (req.action === 'ready' && room.phase === 'lobby' && !host && typeof req.ready === 'boolean') {
    check(req.setup === room.setup, 'กติกาเปลี่ยนแล้ว กรุณากดพร้อมอีกครั้ง')
    p.ready = req.ready
    return
  }
  check(req.version === room.version, 'สถานะห้องเปลี่ยนแล้ว ลองอีกครั้ง')
  if (room.phase === 'lobby') {
    if (req.action === 'settings' && host) {
      const config = settings(req.settings)
      check(config.capacity >= room.players.length, 'จำนวนที่นั่งน้อยกว่าผู้เล่นในห้อง')
      room.settings = config
      room.setup++
      reset(room)
    } else if (req.action === 'start' && host) start(room, now)
    else throw new GameError('ยังทำรายการนี้ไม่ได้')
    return
  }
  if (room.phase === 'won') {
    check(host, 'รอเจ้าของห้องเริ่มรอบใหม่')
    if (req.action === 'replay') {
      for (const x of room.players) x.ready = true
      start(room, now)
    } else {
      check(req.action === 'lobby')
      reset(room)
    }
    return
  }
  check(p.id === room.active && now >= room.unlock, 'ยังไม่ถึงตาคุณ')
  const following = next(room).id
  if (room.phase === 'guess') {
    check(req.action === 'guess' && [0, 1, 2].includes(req.index))
    if (room.options[req.index] === room.rule) {
      room.winner = { name: p.name, avatar: p.avatar, id: p.id }
      room.phase = 'won'
      room.until = 0
      room.notice = null
    } else turn(room, following, now, { kind: 'miss', from: p.id }, 3)
    return
  }
  if (req.action === 'swap') {
    const playable = p.hand.filter((id) => fits(room.rule, room.board, id))
    const notice = { kind: playable.length ? 'denied' : 'swap', from: p.id }
    if (s.reveal) notice.cards = [...p.hand]
    if (!playable.length) {
      p.hand = draw(room, p.hand.length - s.fewer)
      if (!p.hand.length) return beginGuess(room, p.id, now, notice)
    } else if (s.exchange === -1) {
      notice.played = playable[random(playable.length)]
      room.board.push(notice.played)
      p.hand = p.hand.filter((id) => id !== notice.played).concat(draw(room, 1))
    } else p.hand.push(...draw(room, s.exchange))
    turn(room, following, now, notice, s.showSwap)
    return
  }
  const ids = req.cards
  check(
    req.action === 'play' &&
      Array.isArray(ids) &&
      ids.length &&
      (!s.limit || ids.length <= s.limit) &&
      new Set(ids).size === ids.length &&
      ids.every((id) => p.hand.includes(id)),
    'เลือกการ์ดใหม่อีกครั้ง',
  )
  const board = room.board.concat(ids)
  for (let i = room.board.length; i < board.length; i++) {
    if (!fits(room.rule, board, board[i], i)) {
      p.hand.push(...draw(room, s.wrong))
      turn(room, following, now, { kind: 'invalid', from: p.id, cards: ids }, s.showWrong)
      return
    }
  }
  room.board = board
  p.hand = p.hand.filter((id) => !ids.includes(id))
  if (!p.hand.length) beginGuess(room, p.id, now)
  else turn(room, following, now, { kind: 'pass', from: p.id, count: ids.length }, s.pause)
}

// Called on a fresh copy. Only this projection may cross the network.
function view(r, p, now) {
  const { code, phase, version, settings, board, active, unlock, until, end, winner, channel } = r
  const players = r.players.map(({ name, id, avatar, ready, hand, seen }) => ({
    name,
    id,
    avatar,
    ready,
    count: hand.length,
    away: now - seen > 15000,
  }))
  return {
    code,
    phase,
    version,
    setup: r.setup,
    settings,
    board,
    active,
    unlock,
    until,
    end,
    winner,
    channel,
    players,
    me: p.id,
    hand: p.hand,
    now,
    notice: now < unlock ? r.notice : null,
    options: phase === 'guess' && active === p.id ? r.options.map((i) => rules[i][1]) : [],
    answer: phase === 'won' ? rules[r.rule][1] : null,
  }
}

export function update(room, req, now = Date.now()) {
  check(typeof req?.token === 'string' && /^[a-f0-9]{32}$/.test(req.token))
  let changed = false
  let save = false
  if (req.action === 'create') {
    const code = String(100000 + random(900000))
    room = {
      code,
      channel: crypto.randomUUID(),
      version: 0,
      setup: 1,
      settings: settings(req.settings),
      players: [player(req, now)],
    }
    reset(room)
    changed = true
  }
  check(room, 'ไม่พบห้องหรือห้องหมดอายุแล้ว')
  // Existing rooms keep their pre-update trade and answer settings.
  room.settings.fewer ??= 0
  room.settings.reveal ??= 0
  room.settings.decoys ??= 2
  let p = room.players.find((x) => x.token === req.token)
  if (!p && req.action === 'join') {
    check(room.phase === 'lobby', 'เกมเริ่มแล้ว รอรอบถัดไปนะ')
    check(room.players.length < room.settings.capacity, 'ห้องเต็มแล้ว')
    p = player(req, now, room.players)
    room.players.push(p)
    changed = true
  }
  check(p, 'คุณไม่ได้อยู่ในห้องนี้แล้ว')
  if (now - p.seen >= 8000 || req.action !== 'sync') {
    p.seen = now
    save = true
  }
  const before = [room.active, room.phase, room.players.length]
  tick(room, now)
  const advanced = before[0] !== room.active || before[1] !== room.phase || before[2] !== room.players.length
  if (
    !['sync', 'join', 'create'].includes(req.action) &&
    (!advanced || ['leave', 'profile'].includes(req.action))
  ) {
    action(room, p, req, now)
    changed = true
  }
  changed ||= advanced
  if (changed) room.version++
  return { room, save: save || changed, changed, data: req.action === 'leave' ? null : view(room, p, now) }
}
