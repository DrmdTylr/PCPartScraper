import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { Boundary } from './components/Boundary.tsx'
import './tokens.css'
import './app.css'

createRoot(document.getElementById('root')!).render(<Boundary><App /></Boundary>)
