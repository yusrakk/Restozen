import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { pasangHttpStaf } from './lib/http'

// Semua request karyawan membawa JWT (endpoint backend kini dilindungi role)
pasangHttpStaf()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
