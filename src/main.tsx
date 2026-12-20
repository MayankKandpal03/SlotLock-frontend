import './styles/index.css'
import { createRoot } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter } from 'react-router-dom'
import { MotionConfig } from 'motion/react'
import { Toaster } from 'sonner'
import { cache } from '@/lib/api/queries'
import { mock } from '@/lib/api/client'
import App from './app/App'

const html = document.documentElement
const system = matchMedia('(prefers-color-scheme:dark)')
function theme() {
  const pref = localStorage.getItem('theme')
  html.dataset.mode = pref === 'dark' || pref === 'light' ? pref : system.matches ? 'dark' : 'light'
}
theme()
new MutationObserver(theme).observe(html, { attributes: true, attributeFilter: ['data-theme'] })
system.addEventListener('change', theme)
async function start() {
  if (mock) await (await import('./mocks/browser')).startMocks()
  createRoot(document.getElementById('root')!).render(
    <QueryClientProvider client={cache}>
      <MotionConfig reducedMotion="user">
        <BrowserRouter>
          <App />
          <Toaster position="bottom-right" duration={2300} closeButton />
        </BrowserRouter>
      </MotionConfig>
    </QueryClientProvider>,
  )
}
start().catch(() => {
  document.getElementById('root')!.textContent =
    'Unable to start SlotLock. Check your connection and reload the page.'
})
