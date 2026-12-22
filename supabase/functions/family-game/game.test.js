import test from 'node:test'
import assert from 'node:assert/strict'
import { update, card, rules } from './game.js'
import { dispatch, memoryRooms } from './service.js'

const person = (n) => ({ token: String(n).padStart(32, '0'), avatar: n % 9, name: 'คน' + n })
function game(settings = {}) {
  let room
  let now = 100000
  function run(n, action, fields = {}) {
    const result = update(
      structuredClone(room),
      { ...person(n), action, version: room?.version, ...fields },
      now,
    )
    room = result.room
    return result.data
  }
  run(1, 'create', { settings: { countdown: 0, pause: 0, ...settings } })
  run(2, 'join')
  run(2, 'ready', { ready: true, setup: room.setup })
  run(1, 'start')
  room.active = room.players[0].id
  room.board = [0]
  room.rule = 0
  room.players[0].hand = [5, 10, 11]
  room.players[1].hand = [1, 2]
  return {
    run,
    get room() {
      return room
    },
    advance: (seconds) => {
      now += seconds * 1000
    },
  }
}

test('family and teen portraits keep their IDs when joining and resuming a room', async () => {
  const db = memoryRooms()
  const { data: host } = await dispatch(db, { ...person(1), action: 'create', avatar: 8 })
  const code = host.code
  for (const avatar of [-1, 18, 9.5, '9']) {
    await assert.rejects(dispatch(db, { ...person(2), action: 'join', code, avatar }), /รูปโปรไฟล์/)
  }
  for (let avatar = 9; avatar <= 17; avatar++) {
    await dispatch(db, { ...person(avatar), action: 'join', code, avatar })
  }
  const { data } = await dispatch(db, { ...person(1), action: 'sync', code })
  assert.deepEqual(
    data.players.map((p) => p.avatar),
    [8, 9, 10, 11, 12, 13, 14, 15, 16, 17],
  )
})

test('80 distinct combinations and every rule permits a next card', () => {
  const cards = Array.from({ length: 80 }, (_, i) => card(i))
  assert.equal(new Set(cards.map((x) => JSON.stringify(x))).size, 80)
  for (const [, , valid] of rules) {
    assert.ok(cards.every((a) => cards.some((b) => valid(a, b)) && cards.some((b) => !valid(a, b))))
  }
})

test('10 concurrent seats, 100 dealt cards, no client can see other hands or rule', async () => {
  const db = memoryRooms()
  const {
    data: { code },
  } = await dispatch(db, { ...person(1), action: 'create', settings: { deal: 10 } })
  const call = async (n, action, fields = {}) =>
    (await dispatch(db, { code, ...person(n), action, ...fields })).data
  await Promise.all(Array.from({ length: 9 }, (_, i) => call(i + 2, 'join')))
  await assert.rejects(call(11, 'join'), /เต็ม/)
  await assert.rejects(call(11, 'sync'), /ไม่ได้อยู่/)
  let state = await call(1, 'sync')
  assert.equal(state.players.length, 10)
  await assert.rejects(call(2, 'settings', { version: state.version }), /ไม่ได้/)
  await Promise.all(
    Array.from({ length: 9 }, (_, i) => call(i + 2, 'ready', { ready: true, setup: state.setup })),
  )
  state = await call(1, 'sync')
  state = await call(1, 'start', { version: state.version })
  assert.ok(state.players.every((p) => p.count === 10 && !('hand' in p) && !('token' in p)))
  assert.equal(state.answer, null)
  assert.ok(!('rule' in state || 'deck' in state))
  const views = await Promise.all(Array.from({ length: 10 }, (_, i) => call(i + 1, 'sync')))
  assert.equal(new Set([...views.flatMap((v) => v.hand), ...state.board]).size, 101)
  assert.deepEqual(state.hand, views[0].hand)
})

test('out of turn, replayed, duplicate and invented selections are refused', () => {
  const g = game({ limit: 2 })
  assert.throws(() => g.run(2, 'play', { cards: [1] }), /ตาคุณ/)
  for (const cards of [[1], [5, 5], [5, 10, 11], [], [999]]) {
    assert.throws(() => g.run(1, 'play', { cards }), /เลือกการ์ด/)
  }
  const version = g.room.version
  g.run(1, 'play', { cards: [5] })
  assert.throws(() => g.run(1, 'play', { cards: [5], version }), /เปลี่ยนแล้ว/)
})

test('failed batch rolls back, successful swap redraws entire hand', () => {
  const g = game({ wrong: 2 })
  const failed = g.run(1, 'play', { cards: [5, 10, 11] })
  assert.deepEqual(failed.board, [0])
  assert.equal(failed.hand.length, 5)
  assert.deepEqual(failed.notice.cards, [5, 10, 11])
  g.advance(4)
  const swap = g.run(2, 'swap')
  assert.equal(swap.notice.kind, 'swap')
  assert.equal(swap.hand.length, 2)
  g.advance(3)
  const denied = g.run(1, 'swap')
  assert.equal(denied.notice.kind, 'denied')
  assert.equal(denied.hand.length, 6)
})

test('empty hand, wrong guesses pass repeatedly without drawing, winner and replay', () => {
  const g = game()
  const guess = g.run(1, 'play', { cards: [10, 5, 11] })
  assert.equal(guess.phase, 'guess')
  assert.equal(guess.hand.length, 0)
  assert.equal(guess.options.length, 3)
  const index = guess.options.indexOf(rules[0][1])
  const wrong = (index + 1) % 3
  for (const i of [1, 2, 1]) {
    const result = g.run(i, 'guess', { index: wrong })
    assert.equal(result.hand.length, i === 1 ? 0 : 2)
    assert.notEqual(result.me, result.active)
    assert.equal(result.answer, null)
    g.advance(3)
  }
  const won = g.run(2, 'guess', { index })
  assert.equal(won.winner.id, won.me)
  assert.equal(won.answer, rules[0][1])
  assert.throws(() => g.run(2, 'replay'))
  const next = g.run(1, 'replay')
  assert.equal(next.phase, 'play')
  assert.equal(next.board.length, 1)
  assert.equal(next.answer, null)
})

test('server clock drives timeout, total time, disconnect and host transfer', () => {
  const g = game({ turn: 5, total: 1, reconnect: 60 })
  g.advance(6)
  const late = g.run(1, 'play', { cards: [5] })
  assert.equal(late.notice, null)
  assert.notEqual(late.active, late.me)
  assert.deepEqual(late.board, [0])
  g.advance(54)
  const guess = g.run(2, 'sync')
  assert.equal(guess.phase, 'guess')
  assert.equal(guess.active, guess.me)
  g.advance(23)
  const alone = g.run(2, 'sync')
  assert.equal(alone.phase, 'lobby')
  assert.equal(alone.players[0].id, alone.me)
  assert.throws(() => g.run(1, 'sync'), /ไม่ได้อยู่/)
})

test('parallel start requests with the same version apply only once', async () => {
  const db = memoryRooms()
  const {
    data: { code },
  } = await dispatch(db, { action: 'create', ...person(1) })
  const {
    data: { setup },
  } = await dispatch(db, { action: 'join', code, ...person(2) })
  const {
    data: { version },
  } = await dispatch(db, { action: 'ready', code, setup, ready: true, ...person(2) })
  const start = () => dispatch(db, { action: 'start', code, version, ...person(1) })
  const results = await Promise.allSettled([start(), start()])
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal((await db.get(code)).state.phase, 'play')
})

test('lobby edits sync only the requesting seat and preserve readiness and host rights', async () => {
  const db = memoryRooms()
  const {
    data: { code, setup },
  } = await dispatch(db, { action: 'create', ...person(1) })
  const call = async (n, action, fields = {}) =>
    (await dispatch(db, { ...person(n), code, action, ...fields })).data
  const guest = await call(2, 'join')
  await call(2, 'ready', { ready: true, setup })
  const host = await call(1, 'sync')
  await Promise.all([
    call(2, 'profile', { id: host.me, name: '  มะลิ  ', avatar: 17 }),
    call(1, 'profile', { name: 'พ่อ', avatar: 1 }),
  ])
  const synced = await call(1, 'sync')
  assert.deepEqual(
    synced.players.map(({ id, name, avatar, ready }) => [id, name, avatar, ready]),
    [
      [host.me, 'พ่อ', 1, true],
      [guest.me, 'มะลิ', 17, true],
    ],
  )
  await assert.rejects(call(2, 'profile', { name: ' พ่อ ' }), /ชื่อนี้มีคนใช้แล้ว/)
  await assert.rejects(call(2, 'profile', { name: '  ' }), /ชื่อเล่น/)
  await assert.rejects(call(2, 'profile', { name: 'a'.repeat(17) }), /ชื่อเล่น/)
  await assert.rejects(call(2, 'profile', { avatar: 18 }), /รูปโปรไฟล์/)
  await assert.rejects(call(3, 'profile'), /ไม่ได้อยู่/)
  const started = await call(1, 'start', { version: synced.version })
  assert.equal(started.players[1].avatar, 17)
  await assert.rejects(call(2, 'profile'), /ห้องรอ/)
})

test('updated settings invalidate old confirmations', async () => {
  const db = memoryRooms()
  const {
    data: { code },
  } = await dispatch(db, { action: 'create', ...person(1) })
  const {
    data: { version, setup },
  } = await dispatch(db, { action: 'join', code, ...person(2) })
  await dispatch(db, { action: 'settings', settings: { turn: 10 }, code, version, ...person(1) })
  await assert.rejects(
    dispatch(db, { action: 'ready', ready: true, setup, code, ...person(2) }),
    /กติกาเปลี่ยน/,
  )
})
