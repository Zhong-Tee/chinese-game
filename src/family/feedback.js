export function turnKey(room, clock) {
  if (!room || !['play', 'guess'].includes(room.phase) || room.active !== room.me) return null
  if (clock < room.unlock || (room.until && clock >= room.until) || (room.end && clock >= room.end))
    return null
  return [room.channel, room.me, room.phase, room.unlock].join('/')
}

export function createFeedback() {
  let context
  let track
  let pending
  let source
  let lastTurn
  let musicWanted = false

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
    pending = fetch('/family/meadow.mp3')
      .then((response) => {
        if (!response.ok) throw new Error('Music unavailable')
        return response.arrayBuffer()
      })
      .then((data) => context.decodeAudioData(data))
      .then((buffer) => {
        track = buffer
        startLoop()
      })
      .catch(() => {}) // A missing asset must never block a turn. Retry on the next gesture.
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
    // Mobile browsers need an audio context started directly from a gesture.
    interact(click) {
      if (!window.AudioContext) return
      try {
        context ??= new window.AudioContext()
        if (context.state !== 'running') void context.resume().catch(() => {})
        if (click) ping(context.currentTime, 0.055, 0.12)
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
        ping(context.currentTime, 0.13, 0.24)
        ping(context.currentTime + 0.19, 0.13, 0.32)
      }
    },
    close() {
      music(false)
      void context?.close().catch(() => {})
      context = null
    },
  }
}
