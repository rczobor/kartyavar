import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// The Hungarian ő and ű live in the fonts' latin-ext files, which this includes. Inter is
// declared in index.css.
import '@fontsource-variable/bricolage-grotesque/opsz.css'
import './index.css'
import App from './App.tsx'
import { updateOnReturn } from './update.ts'

updateOnReturn()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
