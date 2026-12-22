import test from 'node:test'
import assert from 'node:assert/strict'
import { update, card, rules, fits } from './game.js'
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

test('60 distinct rules, 12 per level, with playable clues and continuations', () => {
  const cards = Array.from({ length: 80 }, (_, i) => i)
  assert.equal(new Set(cards.map((x) => JSON.stringify(card(x)))).size, 80)
  assert.equal(rules.length, 60)
  assert.equal(new Set(rules.map((r) => r[1])).size, 60)
  for (let level = 1; level <= 5; level++) {
    assert.equal(rules.filter(([n]) => n === level).length, 12)
  }
  const signatures = new Set()
  for (const [i, [level, label]] of rules.entries()) {
    const openings = cards.filter((id) => fits(i, [], id))
    assert.ok(openings.length > 0, label)
    let signature = openings.join(',') + '|'
    for (const a of cards) {
      const outcomes = cards.map((b) => Number(fits(i, [a], b)))
      assert.ok(outcomes.includes(1), label)
      signature += outcomes.join('')
      if (level === 5) {
        for (const c of cards) {
          for (let pos = 3; pos <= 8; pos++) {
            const board = Array(pos - 3)
              .fill(0)
              .concat(c, a)
            assert.ok(
              cards.some((b) => fits(i, board, b)),
              label,
            )
          }
        }
        signature += cards.map((b) => Number(fits(i, [0, a], b))).join('')
      }
    }
    assert.ok(signature.split('|')[1].includes('0'), label)
    assert.ok(!signatures.has(signature), label)
    signatures.add(signature)
  }
})

test('all five levels deal seven, with a legal first clue and no overlapping cards', () => {
  for (let level = 0; level <= 5; level++) {
    const g = game({ level })
    for (let n = 0; n < 12; n++) {
      g.room.phase = 'won'
      const view = g.run(1, 'replay')
      assert.ok(!level || rules[g.room.rule][0] === level)
      assert.ok(fits(g.room.rule, [], view.board[0]))
      assert.ok(view.players.every((p) => p.count === 7))
      assert.equal(
        new Set([...view.board, ...g.room.players.flatMap((p) => p.hand), ...g.room.deck]).size,
        80,
      )
    }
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
  const g = game({ wrong: 2, fewer: 0, exchange: 1, showSwap: 2 })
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

test('trade reveals the submitted hand only, plays one fitting card and draws one replacement', () => {
  const g = game()
  g.room.board = [5]
  g.room.players[0].hand = [5 + 80, 0]
  g.room.deck = [23]
  const result = g.run(1, 'swap')
  assert.deepEqual(result.board, [5, 0])
  assert.deepEqual(result.hand, [85, 23])
  const observer = g.run(2, 'sync')
  assert.equal(observer.notice.played, 0)
  assert.deepEqual(observer.notice.cards, [85, 0])
  g.advance(4)
  assert.equal(g.run(2, 'sync').notice, null)
  g.room.players[1].hand = [1, 2]
  const swapped = g.run(2, 'swap')
  assert.equal(swapped.hand.length, 1)
  assert.deepEqual(swapped.notice.cards, [1, 2])
})

test('last-card trade, hidden hands, private same-level choices, timer and handoff', () => {
  const g = game({ reveal: 0, decoys: 1, guess: 12 })
  g.room.players[0].hand = [2]
  const v = g.run(1, 'swap')
  assert.equal(v.phase, 'guess')
  assert.equal(v.hand.length, 0)
  assert.equal(v.me, v.active)
  assert.equal(v.until - v.unlock, 12000)
  assert.equal(v.notice.cards, undefined)
  assert.equal(new Set(v.options).size, 3)
  assert.ok(g.room.options.every((i) => rules[i][0] === 3))
  assert.deepEqual(g.run(2, 'sync').options, [])
  const wrong = v.options.findIndex((x) => x !== rules[0][1])
  assert.throws(() => g.run(1, 'guess', { index: wrong }), /ตาคุณ/)
  g.advance(4)
  assert.deepEqual(g.run(1, 'guess', { index: wrong }).options, [])
  g.advance(3)
  assert.deepEqual(g.run(2, 'sync').options, v.options)
  assert.equal(g.run(2, 'guess', { index: v.options.indexOf(rules[0][1]) }).phase, 'won')
})

test('a failed last-card trade never ends play and legacy rooms keep their settings', () => {
  const g = game({ exchange: 1 })
  delete g.room.settings.fewer
  delete g.room.settings.reveal
  delete g.room.settings.decoys
  const old = g.run(1, 'swap')
  assert.equal(old.hand.length, 4)
  assert.equal(old.notice.cards, undefined)
  assert.equal(old.settings.decoys, 2)
  g.advance(4)
  assert.equal(g.run(2, 'swap').hand.length, 2)
  const fresh = game()
  fresh.room.players[0].hand = [5]
  const v = fresh.run(1, 'swap')
  assert.equal(v.hand.length, 1)
  assert.equal(v.phase, 'play')
  assert.deepEqual(v.board, [0, 5])
})

test('history and position advance inside a multi-card play and roll back on a failed suffix', () => {
  for (const [prefix, pass, fail] of [
    ['ห้ามซ้ำสีสอง', [5, 10, 1], [5, 10, 6]],
    ['สลับสองสี', [5, 1, 6], [5, 1, 10]],
    ['ตำแหน่งคู่ใช้เลข', [1, 2, 3], [1, 2, 4]],
    ['ตำแหน่งที่หาร', [1, 2, 3], [1, 3, 2]],
    ['สองใบแรกเลขซ้ำ', [5, 1, 2], [5, 1, 3]],
  ]) {
    for (const cards of [pass, fail]) {
      const g = game()
      g.room.rule = rules.findIndex((r) => r[1].startsWith(prefix))
      g.room.players[0].hand = [...cards]
      const v = g.run(1, 'play', { cards })
      assert.deepEqual(v.board, cards === pass ? [0, ...cards] : [0], prefix)
      assert.deepEqual(v.hand, cards === pass ? [] : cards, prefix)
    }
  }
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
