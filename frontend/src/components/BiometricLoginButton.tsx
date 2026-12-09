import { useEffect, useState } from 'react'
import { Fingerprint } from 'lucide-react'
import { Spinner } from './UI'
import { biometricLogin, biometricSupported } from '../lib/webauthn'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { apiErrorMessage } from '../lib/api'
import type { User } from '../types'

export function BiometricLoginButton({ email, portal, destination, disabled = false }: { email: string; portal: 'customer' | 'staff'; destination: '/portal' | '/admin'; disabled?: boolean }) {
  const { setUser } = useAuth()
  const { push } = useToast()
  const [supported, setSupported] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => { void biometricSupported().then(setSupported) }, [])

  if (!supported) return null

  const signIn = async () => {
    if (!email.trim()) {
      push('Enter your account email first, then use biometrics.', 'info')
      return
    }
    setBusy(true)
    try {
      const user = await biometricLogin(email.trim(), portal) as User
      setUser(user)
      push('Biometric verification complete.', 'success')
      window.location.assign(destination)
    } catch (error) {
      push(apiErrorMessage(error), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <button type="button" onClick={() => void signIn()} disabled={busy || disabled} className="btn-outline w-full !py-3">
      {busy ? <><Spinner /> Waiting for your device…</> : <><Fingerprint className="h-4 w-4 text-emerald" /> Use fingerprint / Face ID</>}
    </button>
  )
}
