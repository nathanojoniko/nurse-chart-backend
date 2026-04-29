import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import Signup from './Signup.jsx'
import Landing from './Landing.jsx'
import Terms from './Terms.jsx'
import Privacy from './Privacy.jsx'
import SecurityPage from './SecurityPage.jsx'

const path = window.location.pathname;

function pickRoute() {
  if (path === '/' || path === '') return <Landing />;
  if (path === '/signup') return <Signup />;
  if (path === '/terms') return <Terms />;
  if (path === '/privacy') return <Privacy />;
  if (path === '/security') return <SecurityPage />;
  return <App />;
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {pickRoute()}
  </StrictMode>,
)
