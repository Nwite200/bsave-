import { useEffect, useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BriefcaseBusiness, MapPin, ShieldCheck, Users } from 'lucide-react'
import { api, apiErrorMessage } from '../../lib/api'
import { date, money, NIGERIAN_STATES, titleCase } from '../../lib/format'
import type { Customer } from '../../types'
import { Badge, Callout, Field, PageHeader, PageLoader, Spinner, StatusBadge, Tabs } from '../../components/UI'
import { useAuth } from '../../context/AuthContext'
import { BiometricSettings } from '../../components/BiometricSettings'
import { useToast } from '../../context/ToastContext'

export function ProfilePage() {
  const { refresh } = useAuth()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [tab, setTab] = useState('personal')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { data: customer, isLoading } = useQuery({ queryKey: ['customer-profile'], queryFn: async () => (await api.get('/customer/profile')).data.data as Customer })

  const [personal, setPersonal] = useState({ first_name: '', middle_name: '', last_name: '', date_of_birth: '', gender: '', marital_status: '', phone: '', next_of_kin_name: '', next_of_kin_phone: '', next_of_kin_relationship: '' })
  const [employment, setEmployment] = useState({ employment_type: 'employed', employer_name: '', job_title: '', employment_started_on: '', monthly_income: '', other_monthly_income: '' })
  const [address, setAddress] = useState({ type: 'residential', line1: '', line2: '', city: '', state: 'Lagos', postal_code: '', is_primary: true })
  const [business, setBusiness] = useState({ name: '', rc_number: '', sector: '', address: '', monthly_revenue: '', years_operating: '', employees: '' })
  const [guarantor, setGuarantor] = useState({ full_name: '', phone: '', email: '', relationship: '', occupation: '', employer: '', address: '', id_last4: '' })

  useEffect(() => {
    if (!customer) return
    setPersonal({ first_name: customer.first_name, middle_name: customer.middle_name ?? '', last_name: customer.last_name, date_of_birth: customer.date_of_birth?.slice(0, 10) ?? '', gender: customer.gender ?? '', marital_status: customer.marital_status ?? '', phone: customer.phone, next_of_kin_name: customer.next_of_kin_name ?? '', next_of_kin_phone: customer.next_of_kin_phone ?? '', next_of_kin_relationship: customer.next_of_kin_relationship ?? '' })
    setEmployment({ employment_type: customer.employment_type, employer_name: customer.employer_name ?? '', job_title: customer.job_title ?? '', employment_started_on: '', monthly_income: customer.monthly_income, other_monthly_income: customer.other_monthly_income ?? '' })
  }, [customer])

  if (isLoading || !customer) return <PageLoader label="Loading your profile" />

  const save = async (event: FormEvent, endpoint: string, payload: Record<string, unknown>, method: 'put' | 'post' = 'put', success = 'Profile updated.') => {
    event.preventDefault(); setBusy(true); setError('')
    try {
      await api.request({ url: endpoint, method, data: payload })
      toast(success, 'success')
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['customer-profile'] }), refresh()])
    } catch (err) { setError(apiErrorMessage(err)) } finally { setBusy(false) }
  }

  return (
    <div>
      <PageHeader title="Profile" copy={`${customer.reference} · member since ${date(customer.created_at)}`} badge={<StatusBadge status={customer.kyc_status} />} />
      <div className="grid gap-4 lg:grid-cols-[.68fr_1fr]">
        <div className="space-y-4">
          <div className="surface p-5">
            <div className="flex items-center gap-3"><span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-emerald text-[14px] font-bold text-white">{customer.first_name[0]}{customer.last_name[0]}</span><div className="min-w-0"><p className="truncate text-[14px] font-bold">{customer.full_name ?? `${customer.first_name} ${customer.last_name}`}</p><p className="truncate text-[9.5px] text-muted">{customer.email}</p></div></div>
            <div className="mt-5 space-y-2.5 border-t pt-4 text-[10.5px]">{[['Phone', customer.phone], ['Date of birth', date(customer.date_of_birth)], ['Employment', titleCase(customer.employment_type)], ['Monthly income', money(customer.monthly_income)], ['Branch', customer.branch?.name ?? 'Lagos Mainland']].map(([label, value]) => <div key={label} className="flex justify-between gap-3"><span className="text-muted">{label}</span><span className="text-right font-semibold">{value}</span></div>)}</div>
          </div>
          <BiometricSettings />
          <div className="surface p-5"><div className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald" /><p className="text-[11px] font-bold">Profile completeness</p></div><div className="mt-4 space-y-2 text-[10px]">{[['Identity', customer.kyc_status === 'verified'], ['Residential address', Boolean(customer.addresses?.length)], ['Employment details', Boolean(customer.employer_name || customer.employment_type !== 'employed')], ['Next of kin', Boolean(customer.next_of_kin_name)]].map(([label, done]) => <div key={label as string} className="flex items-center justify-between"><span className="text-muted">{label as string}</span><Badge tone={done ? 'green' : 'gold'}>{done ? 'Complete' : 'Pending'}</Badge></div>)}</div></div>
        </div>

        <div className="surface p-5 sm:p-6">
          <Tabs active={tab} onChange={setTab} tabs={[{ key: 'personal', label: 'Personal' }, { key: 'address', label: 'Addresses' }, { key: 'employment', label: 'Employment' }, { key: 'business', label: 'Business' }, { key: 'guarantors', label: 'Guarantors' }]} />
          {error && <p className="mb-4 rounded-lg bg-danger/5 px-3 py-2 text-[10.5px] text-danger">{error}</p>}

          {tab === 'personal' && (
            <form onSubmit={(event) => void save(event, '/customer/profile', personal)} className="space-y-4">
              {customer.kyc_status === 'verified' && <Callout tone="warning">Changing your name, date of birth or phone number will require KYC re-review.</Callout>}
              <div className="grid gap-3 sm:grid-cols-2"><Field label="First name"><input value={personal.first_name} onChange={(e) => setPersonal({ ...personal, first_name: e.target.value })} className="input" /></Field><Field label="Middle name"><input value={personal.middle_name} onChange={(e) => setPersonal({ ...personal, middle_name: e.target.value })} className="input" /></Field></div>
              <div className="grid gap-3 sm:grid-cols-2"><Field label="Last name"><input value={personal.last_name} onChange={(e) => setPersonal({ ...personal, last_name: e.target.value })} className="input" /></Field><Field label="Phone"><input value={personal.phone} onChange={(e) => setPersonal({ ...personal, phone: e.target.value })} className="input" /></Field></div>
              <div className="grid gap-3 sm:grid-cols-2"><Field label="Date of birth"><input type="date" value={personal.date_of_birth} onChange={(e) => setPersonal({ ...personal, date_of_birth: e.target.value })} className="input" /></Field><Field label="Gender"><select value={personal.gender} onChange={(e) => setPersonal({ ...personal, gender: e.target.value })} className="input"><option value="">Select…</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option><option value="prefer_not_to_say">Prefer not to say</option></select></Field></div>
              <Field label="Marital status"><select value={personal.marital_status} onChange={(e) => setPersonal({ ...personal, marital_status: e.target.value })} className="input"><option value="">Select…</option><option value="single">Single</option><option value="married">Married</option><option value="divorced">Divorced</option><option value="widowed">Widowed</option><option value="other">Other</option></select></Field>
              <div className="border-t pt-4"><p className="mb-3 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.12em]"><Users className="h-3.5 w-3.5 text-emerald" /> Next of kin</p><div className="grid gap-3 sm:grid-cols-2"><Field label="Full name"><input value={personal.next_of_kin_name} onChange={(e) => setPersonal({ ...personal, next_of_kin_name: e.target.value })} className="input" /></Field><Field label="Phone"><input value={personal.next_of_kin_phone} onChange={(e) => setPersonal({ ...personal, next_of_kin_phone: e.target.value })} className="input" /></Field></div><Field label="Relationship" className="mt-3"><input value={personal.next_of_kin_relationship} onChange={(e) => setPersonal({ ...personal, next_of_kin_relationship: e.target.value })} className="input" /></Field></div>
              <button className="btn-dark w-full" disabled={busy}>{busy ? <Spinner /> : 'Save personal details'}</button>
            </form>
          )}

          {tab === 'address' && (
            <div className="space-y-5">
              <div className="space-y-2">{customer.addresses?.length ? customer.addresses.map((item) => <div key={item.id} className="flex items-start gap-3 rounded-lg border p-3.5"><MapPin className="mt-0.5 h-4 w-4 text-emerald" /><div className="flex-1"><p className="text-[11px] font-semibold">{titleCase(item.type)} {item.is_primary && <Badge tone="green">Primary</Badge>}</p><p className="mt-1 text-[10px] text-muted">{[item.line1, item.line2, item.city, item.state, item.country].filter(Boolean).join(', ')}</p></div></div>) : <p className="text-[11px] text-muted">No address recorded.</p>}</div>
              <form onSubmit={(event) => void save(event, '/customer/addresses', address, 'post', 'Address saved.')} className="space-y-3 border-t pt-4">
                <p className="text-[10px] font-bold uppercase tracking-[0.12em]">Add an address</p>
                <div className="grid gap-3 sm:grid-cols-2"><Field label="Type"><select value={address.type} onChange={(e) => setAddress({ ...address, type: e.target.value })} className="input"><option value="residential">Residential</option><option value="work">Work</option><option value="business">Business</option><option value="mailing">Mailing</option></select></Field><Field label="Street address"><input value={address.line1} onChange={(e) => setAddress({ ...address, line1: e.target.value })} required className="input" /></Field></div>
                <Field label="Address line 2"><input value={address.line2} onChange={(e) => setAddress({ ...address, line2: e.target.value })} className="input" /></Field>
                <div className="grid gap-3 sm:grid-cols-3"><Field label="City"><input value={address.city} onChange={(e) => setAddress({ ...address, city: e.target.value })} required className="input" /></Field><Field label="State"><select value={address.state} onChange={(e) => setAddress({ ...address, state: e.target.value })} className="input">{NIGERIAN_STATES.map((state) => <option key={state}>{state}</option>)}</select></Field><Field label="Postal code"><input value={address.postal_code} onChange={(e) => setAddress({ ...address, postal_code: e.target.value })} className="input" /></Field></div>
                <button className="btn-dark w-full" disabled={busy}>{busy ? <Spinner /> : 'Save address'}</button>
              </form>
            </div>
          )}

          {tab === 'employment' && (
            <form onSubmit={(event) => void save(event, '/customer/profile', employment)} className="space-y-4">
              <Field label="Employment type"><select value={employment.employment_type} onChange={(e) => setEmployment({ ...employment, employment_type: e.target.value })} className="input"><option value="employed">Employed</option><option value="self_employed">Self-employed</option><option value="business_owner">Business owner</option><option value="unemployed">Unemployed</option><option value="student">Student</option><option value="retired">Retired</option></select></Field>
              <div className="grid gap-3 sm:grid-cols-2"><Field label="Employer name"><input value={employment.employer_name} onChange={(e) => setEmployment({ ...employment, employer_name: e.target.value })} className="input" /></Field><Field label="Job title"><input value={employment.job_title} onChange={(e) => setEmployment({ ...employment, job_title: e.target.value })} className="input" /></Field></div>
              <div className="grid gap-3 sm:grid-cols-2"><Field label="Monthly income"><input type="number" value={employment.monthly_income} onChange={(e) => setEmployment({ ...employment, monthly_income: e.target.value })} className="input" /></Field><Field label="Other monthly income"><input type="number" value={employment.other_monthly_income} onChange={(e) => setEmployment({ ...employment, other_monthly_income: e.target.value })} className="input" /></Field></div>
              <button className="btn-dark w-full" disabled={busy}>{busy ? <Spinner /> : 'Save employment details'}</button>
            </form>
          )}

          {tab === 'business' && (
            <div className="space-y-5">
              {customer.businesses?.length ? customer.businesses.map((item, index) => <div key={index} className="rounded-lg border p-3.5"><div className="flex items-center gap-2"><BriefcaseBusiness className="h-4 w-4 text-emerald" /><p className="text-[11px] font-bold">{String(item.name)}</p></div><p className="mt-1 text-[9.5px] text-muted">{String(item.sector ?? '')} · {String(item.address ?? '')}</p></div>) : <p className="text-[11px] text-muted">No business records yet.</p>}
              <form onSubmit={(event) => void save(event, '/customer/businesses', business, 'post', 'Business details saved.')} className="space-y-3 border-t pt-4">
                <p className="text-[10px] font-bold uppercase tracking-[0.12em]">Add business</p>
                <div className="grid gap-3 sm:grid-cols-2"><Field label="Business name"><input value={business.name} onChange={(e) => setBusiness({ ...business, name: e.target.value })} required className="input" /></Field><Field label="RC number"><input value={business.rc_number} onChange={(e) => setBusiness({ ...business, rc_number: e.target.value })} className="input" /></Field></div>
                <div className="grid gap-3 sm:grid-cols-2"><Field label="Sector"><input value={business.sector} onChange={(e) => setBusiness({ ...business, sector: e.target.value })} className="input" /></Field><Field label="Monthly revenue"><input type="number" value={business.monthly_revenue} onChange={(e) => setBusiness({ ...business, monthly_revenue: e.target.value })} className="input" /></Field></div>
                <Field label="Business address"><input value={business.address} onChange={(e) => setBusiness({ ...business, address: e.target.value })} className="input" /></Field>
                <div className="grid gap-3 sm:grid-cols-2"><Field label="Years operating"><input type="number" value={business.years_operating} onChange={(e) => setBusiness({ ...business, years_operating: e.target.value })} className="input" /></Field><Field label="Employees"><input type="number" value={business.employees} onChange={(e) => setBusiness({ ...business, employees: e.target.value })} className="input" /></Field></div>
                <button className="btn-dark w-full" disabled={busy}>{busy ? <Spinner /> : 'Save business'}</button>
              </form>
            </div>
          )}

          {tab === 'guarantors' && (
            <div className="space-y-5">
              {customer.guarantors?.length ? customer.guarantors.map((item) => <div key={item.id} className="flex items-center justify-between rounded-lg border p-3.5"><div><p className="text-[11px] font-bold">{item.full_name}</p><p className="text-[9px] text-muted">{item.relationship} · {item.phone}</p></div><StatusBadge status={item.status} /></div>) : <p className="text-[11px] text-muted">No guarantors recorded.</p>}
              <form onSubmit={(event) => void save(event, '/customer/guarantors', { ...guarantor, consent: true }, 'post', 'Guarantor recorded for verification.')} className="space-y-3 border-t pt-4">
                <p className="text-[10px] font-bold uppercase tracking-[0.12em]">Add guarantor</p>
                <div className="grid gap-3 sm:grid-cols-2"><Field label="Full name"><input value={guarantor.full_name} onChange={(e) => setGuarantor({ ...guarantor, full_name: e.target.value })} required className="input" /></Field><Field label="Phone"><input value={guarantor.phone} onChange={(e) => setGuarantor({ ...guarantor, phone: e.target.value })} required className="input" /></Field></div>
                <div className="grid gap-3 sm:grid-cols-2"><Field label="Email"><input type="email" value={guarantor.email} onChange={(e) => setGuarantor({ ...guarantor, email: e.target.value })} className="input" /></Field><Field label="Relationship"><input value={guarantor.relationship} onChange={(e) => setGuarantor({ ...guarantor, relationship: e.target.value })} required className="input" /></Field></div>
                <div className="grid gap-3 sm:grid-cols-2"><Field label="Occupation"><input value={guarantor.occupation} onChange={(e) => setGuarantor({ ...guarantor, occupation: e.target.value })} className="input" /></Field><Field label="ID last 4 digits"><input maxLength={4} value={guarantor.id_last4} onChange={(e) => setGuarantor({ ...guarantor, id_last4: e.target.value.replace(/\D/g, '') })} className="input" /></Field></div>
                <Field label="Address"><input value={guarantor.address} onChange={(e) => setGuarantor({ ...guarantor, address: e.target.value })} className="input" /></Field>
                <label className="flex items-start gap-2 text-[9.5px] leading-4 text-muted"><input type="checkbox" required className="mt-0.5 accent-emerald" /> The guarantor has consented to being recorded. Recording a guarantor does not automatically make them liable; enforceability requires a proper agreement.</label>
                <button className="btn-dark w-full" disabled={busy}>{busy ? <Spinner /> : 'Save guarantor'}</button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
