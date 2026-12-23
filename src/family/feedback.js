export function turnKey(room, clock) {
  if (!room || !['play', 'guess'].includes(room.phase) || room.active !== room.me) return null
  if (clock < room.unlock || (room.until && clock >= room.until) || (room.end && clock >= room.end))
    return null
  return [room.channel, room.me, room.phase, room.unlock].join('/')
}

export function playResult(before, after) {
  if (
    !before ||
    !after ||
    before.channel !== after.channel ||
    before.phase !== 'play' ||
    after.version <= before.version
  )
    return null
  // A player leaving can change the version without starting a new turn.
  if (before.unlock === after.unlock && before.active === after.active && before.phase === after.phase)
    return null
  if (after.notice?.kind === 'invalid') return 'incorrect'
  if (after.notice?.kind === 'pass') return 'correct'
  // With a zero pause or an empty hand there is no pass notice. A successful
  // play grows the board and reduces the active hand by exactly the same amount.
  if (after.version !== before.version + 1 || after.notice) return null
  const added = after.board.length - before.board.length
  const remaining = (state) => state.players.find((player) => player.id === before.active)?.count
  return added > 0 && remaining(before) - remaining(after) === added ? 'correct' : null
}

export function createFeedback() {
  let context
  let track
  let pending
  let source
  let lastTurn
  let musicWanted = false
  let effectsEnabled = false
  let effectEnd = 0
  const clips = new Map()

  function loadClip(name) {
    if (!clips.has(name)) {
      const clip = fetch('/family/' + name + '.mp3')
        .then((response) => {
          if (!response.ok) throw new Error('Audio unavailable')
          return response.arrayBuffer()
        })
        .then((data) => context.decodeAudioData(data))
        .catch(() => {
          clips.delete(name)
          return null
        })
      clips.set(name, clip)
    }
    return clips.get(name)
  }

  function effects(enabled) {
    effectsEnabled = enabled
    if (!enabled || !context) return
    void loadClip('correct')
    void loadClip('incorrect')
  }

  async function playEffect(result) {
    if (!result || !effectsEnabled || context?.state !== 'running') return
    const start = context.currentTime
    // A final play can also open the guessing turn in this same update.
    effectEnd = start + 0.72
    const buffer = await loadClip(result)
    if (!buffer || !effectsEnabled || context?.state !== 'running' || context.currentTime - start > 0.6)
      return
    const sound = context.createBufferSource()
    sound.buffer = buffer
    const gain = context.createGain()
    gain.gain.value = 0.7
    sound.connect(gain).connect(context.destination)
    sound.start()
  }

  function startLoop() {
    if (!musicWanted || source || !context || !track) return
    source = context.createBufferSource()
    source.buffer = track
    source.loop = true
    const volume = context.createGain()
    volume.gain.value = 0.22
    source.connect(volume).connect(context.destination)
    source.start()
  }

  function music(enabled) {
    musicWanted = enabled
    if (!enabled) {
      source?.stop()
      source = null
      return
    }
    if (!context || pending) return
    if (track) return startLoop()
    pending = loadClip('meadow')
      .then((buffer) => {
        track = buffer
        startLoop()
      })
      .finally(() => {
        pending = null
      })
  }

  function ping(time, volume, length) {
    const osc = context.createOscillator()
    const gain = context.createGain()
    osc.frequency.setValueAtTime(560, time)
    osc.frequency.exponentialRampToValueAtTime(820, time + 0.09)
    gain.gain.setValueAtTime(volume, time)
    gain.gain.exponentialRampToValueAtTime(0.001, time + length)
    osc.connect(gain).connect(context.destination)
    osc.start(time)
    osc.stop(time + length)
  }

  return {
    music,
    effects,
    playEffect,
    // Mobile browsers need an audio context started directly from a gesture.
    interact(click) {
      if (!window.AudioContext) return
      try {
        context ??= new window.AudioContext()
        if (context.state !== 'running') void context.resume().catch(() => {})
        if (click) ping(context.currentTime, 0.055, 0.12)
        if (effectsEnabled) effects(true)
        if (musicWanted) music(true)
      } catch {
        // Visual alerts and vibration remain available without Web Audio.
      }
    },
    notify(key, sound, vibration) {
      if (!key || key === lastTurn) return
      lastTurn = key
      if (vibration && typeof navigator.vibrate === 'function') navigator.vibrate([110, 65, 160])
      if (sound && context?.state === 'running') {
        const time = Math.max(context.currentTime, effectEnd)
        ping(time, 0.13, 0.24)
        ping(time + 0.19, 0.13, 0.32)
      }
    },
    close() {
      effects(false)
      music(false)
      void context?.close().catch(() => {})
      context = null
    },
  }
}
