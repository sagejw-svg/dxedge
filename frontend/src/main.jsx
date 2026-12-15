// Register service worker for PWA
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}

import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import NextApp from './next/NextApp'
import './index.css'

const path = window.location.pathname
const dial = path === '/next' || path.startsWith('/next/')

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {dial ? <NextApp /> : <App />}
  </React.StrictMode>
)
