import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/manrope'
import '@fontsource-variable/newsreader'
import '../index.css'
import { Providers } from '../app/Providers'
import { CustomerApp } from '../app/CustomerApp'

createRoot(document.getElementById('root')!).render(<StrictMode><Providers><CustomerApp /></Providers></StrictMode>)
