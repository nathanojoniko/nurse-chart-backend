import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import Signup from './Signup.jsx'
import Landing from './Landing.jsx'

const path = window.location.pathname;

function pickRoute() {
  if (path === '/' || path === '') return <Landing />;
  if (path === '/signup') return <Signup />;
  return <App />;
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {pickRoute()}
  </StrictMode>,
)
