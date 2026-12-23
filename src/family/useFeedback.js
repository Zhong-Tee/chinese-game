import { createContext, useEffect, useState } from 'react'
import { createFeedback, turnKey } from './feedback'

export const FeedbackContext = createContext(null)

export function useFeedback(room, clock, playing) {
  const [audio] = useState(createFeedback)
  const [preferences, setPreferences] = useState(() => ({
    sound: localStorage.getItem('farm-sound') !== 'off',
    music: localStorage.getItem('farm-music') !== 'off',
    vibration: localStorage.getItem('farm-vibration') !== 'off',
  }))
  const { sound, music, vibration } = preferences
  const key = turnKey(room, clock)
  const [visible, setVisible] = useState(!document.hidden)
  useEffect(() => {
    const update = () => setVisible(!document.hidden)
    document.addEventListener('visibilitychange', update)
    return () => {
      document.removeEventListener('visibilitychange', update)
      audio.close()
    }
  }, [audio])

  useEffect(() => {
    audio.music(Boolean(visible && playing && sound && music))
  }, [audio, visible, playing, sound, music])

  useEffect(() => {
    if (visible) audio.notify(key, sound, vibration)
  }, [audio, visible, key, sound, vibration])

  useEffect(() => {
    if (!key) return
    const title = document.title
    document.title = '🔔 ถึงตาคุณแล้ว · ใครไม่รู้'
    return () => {
      document.title = title
    }
  }, [key])

  function toggle(name) {
    const enabled = !preferences[name]
    if (name === 'sound' && enabled) audio.interact(true)
    localStorage.setItem('farm-' + name, enabled ? 'on' : 'off')
    setPreferences({ ...preferences, [name]: enabled })
  }
  function interact(event) {
    if (sound) audio.interact(Boolean(event.target.closest('button')))
  }
  return { preferences, toggle, interact }
}
