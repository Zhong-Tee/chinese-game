import test from 'node:test'
import assert from 'node:assert/strict'
import { createFeedback, playResult, turnKey } from './feedback.js'

test('result sounds follow confirmed plays, including empty hands and zero-pause rooms', () => {
  const before = {
    channel: 'a',
    version: 2,
    phase: 'play',
    active: 'me',
    unlock: 5,
    board: [5],
    players: [{ id: 'me', count: 2 }],
  }
  const next = { ...before, version: 3, active: 'other', unlock: 8 }
  const failed = { ...next, notice: { kind: 'invalid' } }
  assert.equal(playResult(before, failed), 'incorrect')
  assert.equal(playResult(failed, { ...failed }), null)
  assert.equal(playResult(failed, { ...failed, version: 4 }), null)
  assert.equal(playResult(null, failed), null)
  assert.equal(playResult(before, { ...next, notice: { kind: 'pass' } }), 'correct')
  assert.equal(playResult(before, { ...next, board: [5, 2], players: [{ id: 'me', count: 1 }] }), 'correct')
  assert.equal(
    playResult(before, {
      ...next,
      phase: 'guess',
      active: 'me',
      board: [5, 2, 3],
      players: [{ id: 'me', count: 0 }],
    }),
    'correct',
  )
  assert.equal(playResult(before, { ...next, board: [5, 2] }), null)
  for (const kind of ['timeout', 'swap', 'denied', 'miss'])
    assert.equal(playResult(before, { ...next, notice: { kind } }), null)
})

test('correct and incorrect clips load once and respect the effects switch without music', async (t) => {
  const originalWindow = globalThis.window
  const sounds = []
  class AudioContext {
    state = 'running'
    currentTime = 1
    decodeAudioData(data) {
      return data
    }
    createGain() {
      return { gain: {}, connect() {} }
    }
    createBufferSource() {
      return {
        connect: (node) => node,
        start() {
          sounds.push(this.buffer)
        },
      }
    }
  }
  t.after(() => {
    if (originalWindow) globalThis.window = originalWindow
    else delete globalThis.window
  })
  globalThis.window = { AudioContext }
  const fetchClip = t.mock.method(globalThis, 'fetch', async (url) => ({ ok: true, arrayBuffer: () => url }))
  const audio = createFeedback()
  audio.effects(true)
  audio.interact(false)
  await audio.playEffect('correct')
  await audio.playEffect('incorrect')
  audio.effects(false)
  await audio.playEffect('incorrect')
  audio.effects(true)
  await audio.playEffect('correct')
  assert.deepEqual(sounds, ['/family/correct.mp3', '/family/incorrect.mp3', '/family/correct.mp3'])
  assert.equal(fetchClip.mock.callCount(), 2)
})

const room = { channel: 'a', phase: 'play', me: 'one', active: 'one', unlock: 100, until: 200, end: 0 }

test('turn cues wait for the countdown, ignore observers and expire with either deadline', () => {
  assert.equal(turnKey(null, 100), null)
  assert.equal(turnKey(room, 99), null)
  assert.equal(turnKey(room, 200), null)
  for (const change of [{ active: 'two' }, { phase: 'won' }, { phase: 'lobby' }, { end: 100 }]) {
    assert.equal(turnKey({ ...room, ...change }, 100), null)
  }
  const key = turnKey(room, 100)
  assert.ok(key)
  assert.equal(turnKey({ ...room, version: 7 }, 180), key)
  assert.notEqual(turnKey({ ...room, phase: 'guess' }, 100), key)
  assert.notEqual(turnKey({ ...room, unlock: 150 }, 150), key)
})

test('a double alert and one vibration per turn, independent switches and unsupported devices', (t) => {
  const calls = []
  const pulses = []
  const parameter = { setValueAtTime() {}, exponentialRampToValueAtTime() {} }
  class AudioContext {
    state = 'running'
    currentTime = 0
    createOscillator() {
      return { frequency: parameter, connect: (node) => node, start: (time) => pulses.push(time), stop() {} }
    }
    createGain() {
      return { gain: parameter, connect() {} }
    }
  }
  const originalWindow = globalThis.window
  const original = Object.getOwnPropertyDescriptor(navigator, 'vibrate')
  t.after(() => {
    if (originalWindow) globalThis.window = originalWindow
    else delete globalThis.window
    if (original) Object.defineProperty(navigator, 'vibrate', original)
    else delete navigator.vibrate
  })
  globalThis.window = { AudioContext }
  Object.defineProperty(navigator, 'vibrate', { configurable: true, value: (pattern) => calls.push(pattern) })
  const audio = createFeedback()
  audio.interact(false)
  for (const clock of [90, 100, 140, 199, 200]) audio.notify(turnKey(room, clock), true, true)
  assert.deepEqual(pulses, [0, 0.19])
  assert.deepEqual(calls, [[110, 65, 160]])
  audio.notify('guess', false, true)
  audio.notify('next', true, false)
  assert.equal(pulses.length, 4)
  assert.equal(calls.length, 2)
  delete navigator.vibrate
  audio.notify('mobile', true, true)
  assert.equal(pulses.length, 6)
})

test('loop waits for a gesture and never restarts on a late download after leaving play', async (t) => {
  const originalWindow = globalThis.window
  let loading
  let starts = 0
  let stops = 0
  class AudioContext {
    state = 'running'
    decodeAudioData() {
      return 'track'
    }
    createGain() {
      return { gain: {}, connect() {} }
    }
    createBufferSource() {
      return {
        connect: (node) => node,
        start() {
          assert.equal(this.loop, true)
          starts++
        },
        stop() {
          stops++
        },
      }
    }
    async close() {}
  }
  t.after(() => {
    if (originalWindow) globalThis.window = originalWindow
    else delete globalThis.window
  })
  globalThis.window = { AudioContext }
  const download = t.mock.method(
    globalThis,
    'fetch',
    () =>
      new Promise((resolve) => {
        loading = resolve
      }),
  )
  const audio = createFeedback()
  audio.music(true)
  assert.equal(download.mock.callCount(), 0)
  audio.interact(false)
  audio.music(false)
  loading({ ok: true, arrayBuffer: () => new ArrayBuffer(4) })
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(starts, 0)
  audio.music(true)
  audio.music(true)
  audio.interact(false)
  assert.equal(starts, 1)
  audio.music(false)
  audio.music(true)
  audio.close()
  assert.equal(download.mock.callCount(), 1)
  assert.equal(starts, 2)
  assert.equal(stops, 2)
})
