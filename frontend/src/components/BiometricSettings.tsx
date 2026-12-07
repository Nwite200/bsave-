import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Fingerprint, KeyRound, ScanFace, ShieldCheck, Trash2 } from 'lucide-react'
import { api, apiErrorMessage } from '../lib/api'
import { biometricSupported, enrollBiometric, type WebAuthnCredentialInfo } from '../lib/webauthn'
import { Badge, Callout, Spinner } from './UI'
import { useToast } from '../context/ToastContext'
import { dateTime } from '../lib/format'
import { NativeAppLockSettings } from './native/NativeExperience'

interface BiometricStatus { supported: boolean; credentials: WebAuthnCredentialInfo[]; note: string }

export function BiometricSettings() {
  const { push } = useToast()
  const queryClient = useQueryClient()
  const [supported, setSupported] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const { data, isLoading } = useQuery({
    queryKey: ['biometric-status'],
    queryFn: async () => (await api.get('/auth/webauthn')).data as BiometricStatus,
  })

  useEffect(() => { void biometricSupported().then(setSupported) }, [])

  const enable = async () => {
    setBusy(true)
    try {
      await enrollBiometric()
      push('Fingerprint / Face ID sign-in is enabled on this device.', 'success')
      await queryClient.invalidateQueries({ queryKey: ['biometric-status'] })
    } catch (error) {
      push(apiErrorMessage(error), 'error')
    } finally {
      setBusy(false)
    }
  }

  const remove = async (credential: WebAuthnCredentialInfo) => {
    if (!window.confirm(`Remove biometric sign-in for “${credential.name}”?`)) return
    setBusy(true)
    try {
      await api.delete(`/auth/webauthn/${credential.id}`)
      push('Biometric credential removed.', 'success')
      await queryClient.invalidateQueries({ queryKey: ['biometric-status'] })
    } catch (error) {
      push(apiErrorMessage(error), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="surface p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2"><span className="grid h-9 w-9 place-items-center rounded-full bg-emerald-soft text-emerald"><Fingerprint className="h-4 w-4" /></span><div><p className="text-[12px] font-bold">Biometric sign-in</p><p className="text-[9px] text-muted">Fingerprint · Face ID · Windows Hello</p></div></div>
        <Badge tone={data?.credentials.length ? 'green' : 'neutral'}>{data?.credentials.length ? 'Enabled' : 'Not set up'}</Badge>
      </div>

      {isLoading ? <div className="mt-4 skeleton h-16" /> : (
        <>
          <div className="mt-4 space-y-2">
            {data?.credentials.length ? data.credentials.map((credential) => (
              <div key={credential.id} className="flex items-center gap-2 rounded-lg border bg-cream/40 px-3 py-2.5">
                <ScanFace className="h-4 w-4 text-emerald" />
                <div className="min-w-0 flex-1"><p className="text-[10.5px] font-semibold">{credential.name}</p><p className="text-[8.5px] text-muted">Added {dateTime(credential.created_at)}{credential.last_used_at ? ` · Last used ${dateTime(credential.last_used_at)}` : ''}</p></div>
                <button onClick={() => void remove(credential)} disabled={busy} className="text-muted hover:text-danger" aria-label="Remove biometric credential"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            )) : <p className="text-[10px] leading-4 text-muted">Sign in without a password using the biometric sensor already protected by your device.</p>}
          </div>

          {supported === false ? (
            <Callout tone="info">This browser or device does not expose a platform biometric authenticator. Use a supported phone, Face ID/Touch ID device or Windows Hello over HTTPS/localhost.</Callout>
          ) : (
            <button onClick={() => void enable()} disabled={busy || supported === null} className="btn-dark mt-4 w-full !py-2.5 !text-[10.5px]">
              {busy ? <><Spinner /> Waiting for device…</> : <><Fingerprint className="h-3.5 w-3.5" /> Enable fingerprint / Face ID on this device</>}
            </button>
          )}
          <p className="mt-3 flex gap-1.5 text-[8.5px] leading-4 text-muted"><ShieldCheck className="mt-0.5 h-3 w-3 shrink-0 text-emerald" /> The biometric never leaves your device. Budget S Bank stores only a public key and a signature counter. Removing a device revokes it immediately.</p>
          <p className="mt-2 flex gap-1.5 text-[8.5px] leading-4 text-muted"><KeyRound className="mt-0.5 h-3 w-3 shrink-0 text-gold" /> Keep password sign-in available as a fallback. Biometrics do not replace your password.</p>
          <NativeAppLockSettings />
        </>
      )}
    </div>
  )
}
