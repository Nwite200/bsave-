import { Providers } from './app/Providers'
import { CustomerApp } from './app/CustomerApp'

/** Legacy single-app entry retained for local tooling. Production uses entries/*. */
export default function App() {
  return <Providers><CustomerApp /></Providers>
}
