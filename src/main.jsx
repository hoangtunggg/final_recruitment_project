import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './i18n'
import App from './App.jsx'
import { RuntimeFlagsProvider } from './context/RuntimeFlagsContext.jsx'
import { installStaleChunkReload } from './utils/stale-chunk-reload'

installStaleChunkReload()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <RuntimeFlagsProvider>
      <App />
    </RuntimeFlagsProvider>
  </StrictMode>,
)
