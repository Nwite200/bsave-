import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, Camera, CheckCircle2, Clock3, Download, ShieldCheck, Upload } from 'lucide-react'
import { api, apiErrorMessage, downloadFile } from '../../lib/api'
import { date, titleCase } from '../../lib/format'
import type { CustomerDocument } from '../../types'
import { Badge, Callout, Field, PageHeader, PageLoader, Spinner, StatusBadge } from '../../components/UI'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { usePublicConfig } from '../../hooks/usePublicConfig'

interface KycData {
  customer_kyc_status: string
  record: {
    nin_last4?: string
    bvn_last4?: string
    nin_status?: string
    bvn_status?: string
    liveness_status?: string
    address_status?: string
    document_status?: string
    overall_status?: string
    review_notes?: string
    verified_at?: string
    face_captured_at?: string
    metadata?: Record<string, unknown>
  } | null
  documents: CustomerDocument[]
  verifications: Array<Record<string, unknown>>
  provider_mode: string
}

export function KycPage() {
  const { user, refresh } = useAuth()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const { data: config } = usePublicConfig()
  const { data, isLoading } = useQuery({ queryKey: ['customer-kyc'], queryFn: async () => (await api.get('/customer/kyc')).data.data as KycData })
  const [uploadType, setUploadType] = useState('government_id')
  const [file, setFile] = useState<File | null>(null)
  const [nin, setNin] = useState('')
  const [bvn, setBvn] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [selfie, setSelfie] = useState<File | null>(null)
  const [faceConsent, setFaceConsent] = useState(false)
  const [emailCode, setEmailCode] = useState(''); const [phoneCode, setPhoneCode] = useState('')
  const [debugEmail, setDebugEmail] = useState<string | null>(null); const [debugPhone, setDebugPhone] = useState<string | null>(null)

  if (isLoading || !data) return <PageLoader label="Loading identity vault" />

  const verified = data.customer_kyc_status === 'verified'
  const documents = data.documents
  const has = (type: string) => documents.some((document) => document.type === type && ['pending', 'verified'].includes(document.status))

  const upload = async (event: FormEvent) => {
    event.preventDefault()
    if (!file) return
    setBusy(true); setError('')
    const form = new FormData()
    form.append('file', file); form.append('type', uploadType)
    try {
      await api.post('/customer/documents', form)
      toast('Document uploaded securely.', 'success')
      setFile(null)
      await queryClient.invalidateQueries({ queryKey: ['customer-kyc'] })
    } catch (err) { setError(apiErrorMessage(err)) } finally { setBusy(false) }
  }

  const submitKyc = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('')
    try {
      const response = await api.post('/customer/kyc/identity', { nin: nin || undefined, bvn: bvn || undefined, declare_accurate: true, consent_verification: true })
      toast(response.data.message, 'success')
      setNin(''); setBvn('')
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['customer-kyc'] }), refresh()])
    } catch (err) { setError(apiErrorMessage(err)) } finally { setBusy(false) }
  }

  const submitFace = async (event: FormEvent) => {
    event.preventDefault()
    if (!selfie) return
    setBusy(true); setError('')
    const form = new FormData()
    form.append('selfie', selfie)
    form.append('consent_biometric', '1')
    try {
      const response = await api.post('/customer/kyc/face', form)
      toast(response.data.message, 'success')
      setSelfie(null); setFaceConsent(false)
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['customer-kyc'] }), refresh()])
    } catch (err) { setError(apiErrorMessage(err)) } finally { setBusy(false) }
  }

  const sendEmail = async () => {
    setBusy(true)
    try { const response = await api.post('/auth/email/send-code'); setDebugEmail(response.data.debug_code); toast('Verification code queued.', 'info') } catch (err) { toast(apiErrorMessage(err), 'error') } finally { setBusy(false) }
  }
  const verifyEmail = async () => {
    setBusy(true)
    try { await api.post('/auth/email/verify', { code: emailCode }); toast('Email verified.', 'success'); await refresh() } catch (err) { toast(apiErrorMessage(err), 'error') } finally { setBusy(false) }
  }
  const sendPhone = async () => {
    setBusy(true)
    try { const response = await api.post('/auth/phone/send-code'); setDebugPhone(response.data.debug_code); toast('SMS verification code queued.', 'info') } catch (err) { toast(apiErrorMessage(err), 'error') } finally { setBusy(false) }
  }
  const verifyPhone = async () => {
    setBusy(true)
    try { await api.post('/auth/phone/verify', { code: phoneCode }); toast('Phone verified.', 'success'); await refresh() } catch (err) { toast(apiErrorMessage(err), 'error') } finally { setBusy(false) }
  }

  return (
    <div>
      <PageHeader title="Identity & KYC" copy="A private, document-led verification workflow. Provider checks stay explicitly marked until an authorised integration is active." badge={<StatusBadge status={data.customer_kyc_status} />} />

      {verified ? (
        <div className="mb-5 rounded-[1.1rem] border border-emerald/20 bg-emerald-soft/60 p-5">
          <div className="flex items-start gap-3"><CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald" /><div><p className="text-[13px] font-bold text-emerald-deep">Identity verified</p><p className="mt-1 text-[10.5px] leading-5 text-muted">Verified {date(data.record?.verified_at)} through document review. {data.record?.review_notes ? `Note: ${data.record.review_notes}` : ''}</p><p className="mt-2 text-[9px] text-muted">Provider checks: awaiting authorised provider. Manual review does not claim a BVN/NIN database response.</p></div></div>
        </div>
      ) : (
        <div className="mb-5"><Callout tone="warning" title={`Current status: ${titleCase(data.customer_kyc_status)}`}>Upload the three required documents, verify your contact channels, then submit for review. Identity numbers are stored masked; never share them in support messages.</Callout></div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1.05fr_.95fr]">
        <div className="space-y-4">
          <div className="surface p-5 sm:p-6">
            <div className="flex items-center justify-between"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Required documents</p><span className="text-[9px] text-muted">{documents.length} uploaded</span></div>
            <div className="mt-4 space-y-2">
              {[['government_id', 'Government-issued ID'], ['proof_of_address', 'Proof of address'], ['selfie', 'Clear selfie']].map(([type, label]) => {
                const doc = documents.find((item) => item.type === type)
                return <div key={type} className="flex items-center gap-3 rounded-lg border bg-cream/40 px-3.5 py-3"><span className={`grid h-8 w-8 place-items-center rounded-full ${has(type) ? 'bg-emerald-soft text-emerald' : 'bg-white text-muted'}`}>{has(type) ? <CheckCircle2 className="h-4 w-4" /> : <Upload className="h-4 w-4" />}</span><div className="min-w-0 flex-1"><p className="text-[11px] font-semibold">{label}</p><p className="truncate text-[9px] text-muted">{doc ? `${doc.original_name} · ${titleCase(doc.status)}` : 'Not uploaded'}</p></div>{doc && <button onClick={() => void downloadFile(`/customer/documents/${doc.id}/download`, doc.original_name)} className="text-muted hover:text-emerald" aria-label="Download"><Download className="h-3.5 w-3.5" /></button>}</div>
              })}
            </div>

            <form onSubmit={upload} className="mt-5 rounded-xl border border-dashed bg-cream/30 p-4">
              <div className="grid gap-3 sm:grid-cols-2"><Field label="Document type"><select value={uploadType} onChange={(e) => setUploadType(e.target.value)} className="input !py-2.5"><option value="government_id">Government ID</option><option value="proof_of_address">Proof of address</option><option value="selfie">Selfie</option><option value="bank_statement">Bank statement</option><option value="payslip">Payslip</option><option value="business_registration">Business registration</option><option value="utility_bill">Utility bill</option><option value="other">Other</option></select></Field><Field label="File" hint="JPG, PNG or PDF · max 5 MB"><input type="file" accept=".jpg,.jpeg,.png,.pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="input !py-2 file:mr-2 file:rounded-md file:border-0 file:bg-emerald-soft file:px-2 file:py-1 file:text-[10px] file:font-semibold file:text-emerald" /></Field></div>
              {error && <p className="mt-2 text-[10px] text-danger">{error}</p>}
              <button className="btn-outline mt-3 w-full !py-2.5 !text-[10.5px]" disabled={!file || busy}>{busy ? <Spinner /> : 'Upload securely'}</button>
            </form>
          </div>

          <div className="surface p-5 sm:p-6">
            <p className="text-[11px] font-bold uppercase tracking-[0.13em]">BVN and NIN</p>
            <form onSubmit={submitKyc} className="mt-4 space-y-4">
              <div className="grid gap-3 sm:grid-cols-2"><Field label="NIN" hint="11 digits · only last 4 stored"><input value={nin} onChange={(e) => setNin(e.target.value.replace(/\D/g, '').slice(0, 11))} inputMode="numeric" className="input" placeholder="•••••••••••" /></Field><Field label="BVN" hint="11 digits · only last 4 stored"><input value={bvn} onChange={(e) => setBvn(e.target.value.replace(/\D/g, '').slice(0, 11))} inputMode="numeric" className="input" placeholder="•••••••••••" /></Field></div>
              <div className="space-y-2 rounded-lg border bg-cream/50 p-3.5 text-[10px] leading-5 text-muted">
                <label className="flex items-start gap-2"><input type="checkbox" required className="mt-0.5 accent-emerald" /> I declare that the BVN and NIN belong to me and are accurate.</label>
                <label className="flex items-start gap-2"><input type="checkbox" required className="mt-0.5 accent-emerald" /> I consent to verification through an eligible provider when available and to review by authorised staff.</label>
              </div>
              <button className="btn-dark w-full" disabled={busy || verified}>{busy ? <><Spinner /> Submitting…</> : verified ? 'Already verified' : 'Submit identity for review'}</button>
              <p className="text-[8.5px] leading-4 text-muted">Sandbox: submitting does not perform a live BVN/NIN lookup. The numbers are fingerprinted for duplicate checks and queued for review.</p>
            </form>
          </div>

          <div className="surface p-5 sm:p-6">
            <p className="text-[11px] font-bold uppercase tracking-[0.13em]">Face verification</p>
            <form onSubmit={submitFace} className="mt-4 space-y-4">
              <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed bg-cream/40 px-3 py-3">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-emerald-soft text-emerald"><Camera className="h-4 w-4" /></span>
                <span className="min-w-0 flex-1"><span className="block text-[10.5px] font-semibold">{selfie ? selfie.name : 'Take or choose a selfie'}</span><span className="block text-[8.5px] text-muted">JPG or PNG · max 5 MB · stored privately</span></span>
                <input type="file" accept="image/*" capture="user" required className="sr-only" onChange={(e) => setSelfie(e.target.files?.[0] ?? null)} />
              </label>
              <label className="flex items-start gap-2 text-[10px] leading-5 text-muted"><input type="checkbox" checked={faceConsent} onChange={(e) => setFaceConsent(e.target.checked)} className="mt-0.5 accent-emerald" required /> I consent to a face capture being stored and reviewed by authorised staff. Sandbox does not perform a live biometric match.</label>
              <button className="btn-dark w-full" disabled={busy || !selfie || !faceConsent}>{busy ? <><Spinner /> Uploading…</> : 'Submit face capture'}</button>
              {data.record?.face_captured_at && <p className="flex items-center gap-1.5 text-[9px] font-semibold text-emerald"><CheckCircle2 className="h-3 w-3" /> Face capture received {date(data.record.face_captured_at)}</p>}
            </form>
          </div>
        </div>

        <div className="space-y-4">
          <div className="surface p-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.13em]">Contact verification</p>
            <div className="mt-4 space-y-4">
              <div className="rounded-lg border p-3.5">
                <div className="flex items-center justify-between"><div><p className="text-[11px] font-semibold">Email</p><p className="text-[9px] text-muted">{user?.email} · {user?.email_verified_at ? 'verified' : 'not verified'}</p></div>{user?.email_verified_at ? <Badge tone="green">Verified</Badge> : <button onClick={() => void sendEmail()} className="text-[9.5px] font-bold text-emerald">Send code</button>}</div>
                {!user?.email_verified_at && <div className="mt-3 flex gap-2"><input value={emailCode} onChange={(e) => setEmailCode(e.target.value.replace(/\D/g, '').slice(0, 6))} className="input !py-2 !text-center !text-[12px] tracking-[0.2em]" placeholder="000000" /><button onClick={() => void verifyEmail()} disabled={emailCode.length !== 6} className="btn-outline !px-3 !py-2 !text-[10px]">Verify</button></div>}
                {debugEmail && import.meta.env.DEV && <p className="mt-1.5 text-[9px] text-muted">Local code: <strong>{debugEmail}</strong></p>}
              </div>
              <div className="rounded-lg border p-3.5">
                <div className="flex items-center justify-between"><div><p className="text-[11px] font-semibold">Phone</p><p className="text-[9px] text-muted">{user?.customer?.phone} · {user?.customer?.phone_verified_at ? 'verified' : 'not verified'}</p></div>{user?.customer?.phone_verified_at ? <Badge tone="green">Verified</Badge> : <button onClick={() => void sendPhone()} className="text-[9.5px] font-bold text-emerald">Send code</button>}</div>
                {!user?.customer?.phone_verified_at && <div className="mt-3 flex gap-2"><input value={phoneCode} onChange={(e) => setPhoneCode(e.target.value.replace(/\D/g, '').slice(0, 6))} className="input !py-2 !text-center !text-[12px] tracking-[0.2em]" placeholder="000000" /><button onClick={() => void verifyPhone()} disabled={phoneCode.length !== 6} className="btn-outline !px-3 !py-2 !text-[10px]">Verify</button></div>}
                {debugPhone && import.meta.env.DEV && <p className="mt-1.5 text-[9px] text-muted">Local code: <strong>{debugPhone}</strong></p>}
                <p className="mt-2 text-[8.5px] leading-4 text-muted">SMS delivery mode: {config?.regulatory.simulation_mode ? 'log only until a provider is configured' : 'provider'}. Codes are never shown outside local development.</p>
              </div>
            </div>
          </div>

          <div className="surface p-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.13em]">Verification checklist</p>
            <div className="mt-4 space-y-3">
              {[['Email verified', !!user?.email_verified_at], ['Phone verified', !!user?.customer?.phone_verified_at], ['Government ID uploaded', has('government_id')], ['Proof of address uploaded', has('proof_of_address')], ['Selfie uploaded', has('selfie')], ['Face capture received', !!data.record?.face_captured_at], ['Staff review complete', verified]].map(([label, done]) => <div key={label as string} className="flex items-center gap-2.5 text-[10.5px]"><span className={`grid h-5 w-5 place-items-center rounded-full ${done ? 'bg-emerald-soft text-emerald' : 'border bg-cream text-muted'}`}>{done ? <CheckCircle2 className="h-3 w-3" /> : <Clock3 className="h-3 w-3" />}</span><span className={done ? 'font-semibold' : 'text-muted'}>{label as string}</span></div>)}
            </div>
          </div>

          <div className="rounded-[1.1rem] border border-emerald/15 bg-emerald-soft/40 p-5">
            <div className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald" /><p className="text-[11px] font-bold">How your data is handled</p></div>
            <ul className="mt-3 space-y-2 text-[9.5px] leading-4 text-muted">
              <li>Documents are stored privately, outside the public web root.</li>
              <li>Full BVN and NIN values are never displayed in dashboards or logs.</li>
              <li>Only staff with KYC permission can open a submitted document.</li>
              <li>We do not store raw fingerprints or facial biometric templates.</li>
            </ul>
          </div>

          {data.record && (
            <div className="surface p-5">
              <p className="text-[11px] font-bold uppercase tracking-[0.13em]">Provider checks</p>
              <div className="mt-3 space-y-2 text-[10px]">{[['NIN', data.record.nin_status], ['BVN', data.record.bvn_status], ['Liveness', data.record.liveness_status], ['Address', data.record.address_status]].map(([label, value]) => <div key={label} className="flex items-center justify-between"><span className="text-muted">{label}</span><Badge tone="gold">{titleCase(value ?? 'awaiting_provider')}</Badge></div>)}</div>
              <p className="mt-3 flex gap-1.5 text-[8.5px] leading-4 text-muted"><AlertCircle className="mt-0.5 h-3 w-3 shrink-0" /> Provider access is disabled until the business holds the required eligibility and provider agreement.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
