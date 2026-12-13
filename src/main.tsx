import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { api, AuthError, getName } from './api'
import { isStandalone, usePath } from './router'
import { clearSavedSnapshot, loadSavedSnapshot, startSync } from './sync'
import { trackVisualViewport } from './viewport'
import { Dashboard } from './pages/Dashboard'
import { RoomPage } from './pages/RoomPage'
import { NeedPage } from './pages/NeedPage'
import { ItemPage } from './pages/ItemPage'
import { ProductsPage } from './pages/ProductsPage'
import { PlanBuilder } from './pages/PlanBuilder'
import { NeedsPage } from './pages/NeedsPage'
import { Login } from './pages/Login'
import { Loading } from './components/ui'
import './styles.css'

type AuthState = 'checking' | 'in' | 'needs-password' | 'needs-name'

function Routes() {
  const path = usePath()
  const [, kind, id] = path.split('/')
  if (kind === 'r' && id) return <RoomPage key={id} id={id} />
  if (kind === 'n' && id) return <NeedPage key={id} id={id} />
  if (kind === 'i' && id) return <ItemPage key={id} id={id} />
  if (kind === 'urunler') return <ProductsPage />
  if (kind === 'p' && id) return <PlanBuilder key={id} id={id} />
  if (kind === 'ihtiyaclar') return <NeedsPage />
  return <Dashboard />
}

// Show the copy saved on this device right away; the server is asked in the background.
const hadSavedData = loadSavedSnapshot()

function App() {
  // with saved data and a name, start signed in and let the background check correct us
  const [auth, setAuth] = useState<AuthState>(hadSavedData && getName() ? 'in' : 'checking')

  async function check() {
    try {
      await api('/me')
      setAuth(getName() ? 'in' : 'needs-name')
    } catch (e) {
      if (e instanceof AuthError) {
        clearSavedSnapshot()
        setAuth('needs-password')
      } else setAuth((a) => (a === 'checking' ? 'in' : a))
    }
  }

  useEffect(() => {
    check()
    const onUnauthorized = () => setAuth('needs-password')
    window.addEventListener('hd:unauthorized', onUnauthorized)
    return () => window.removeEventListener('hd:unauthorized', onUnauthorized)
  }, [])

  useEffect(() => {
    if (auth === 'in') startSync()
  }, [auth])

  if (auth === 'checking') return <Loading />
  if (auth !== 'in') return <Login needsPassword={auth === 'needs-password'} onDone={() => setAuth('in')} />
  return <Routes />
}

if (isStandalone()) document.documentElement.classList.add('standalone')
trackVisualViewport()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
