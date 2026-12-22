import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { initializeTheme } from './utils/theme'
import { initializeStandaloneViewport } from './utils/standaloneViewport'

initializeTheme()
initializeStandaloneViewport()
const family = new URLSearchParams(window.location.search).has('family')
if (family) document.title = 'ใครไม่รู้ · Family Games'
const { default: App } = family
  ? await import('./family/Family.jsx')
  : await import('./App.jsx')

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
