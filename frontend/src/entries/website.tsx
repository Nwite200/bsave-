import { createRoot } from 'react-dom/client'
import '@fontsource-variable/manrope'
import '@fontsource-variable/newsreader'
import '../index.css'
import { Providers } from '../app/Providers'
import { WebsiteApp } from '../app/WebsiteApp'

createRoot(document.getElementById('root')!).render(<Providers><WebsiteApp /></Providers>)
