import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, KeyRound, LockKeyhole, Save, Send, ShieldCheck, Sparkles, UserPlus } from 'lucide-react'
import { api, apiErrorMessage } from '../../lib/api'
import { dateTime, titleCase } from '../../lib/format'
import type { Permission, Role, StaffUser, SystemSetting } from '../../types'
import { Badge, Callout, Field, Modal, PageHeader, PageLoader, Spinner, Tabs } from '../../components/UI'
import { useAuth } from '../../context/AuthContext'
import { BiometricSettings } from '../../components/BiometricSettings'
import { useToast } from '../../context/ToastContext'

interface StaffData { staff: StaffUser[]; roles: Array<Role & { permissions: Permission[] }>; permissions: Permission[]; branches: Array<{ id: number; name: string; code: string }> }

export function AdminStaffPage({ permissionsMode = false }: { permissionsMode?: boolean }) {
  const queryClient = useQueryClient(); const { toast } = useToast(); const { hasPermission } = useAuth()
  const [tab, setTab] = useState(permissionsMode ? 'permissions' : 'staff')
  const [modalOpen, setModalOpen] = useState(false); const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({ name: '', email: '', phone: '', role_id: '', branch_id: '', password: '', staff_code: '' })
  const { data, isLoading } = useQuery({ queryKey: ['admin-staff'], queryFn: async () => (await api.get('/admin/staff')).data as StaffData })

  const create = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true)
    try { await api.post('/admin/staff', { ...form, role_id: Number(form.role_id), branch_id: form.branch_id ? Number(form.branch_id) : null }); toast('Staff account created.', 'success'); setModalOpen(false); await queryClient.invalidateQueries({ queryKey: ['admin-staff'] }) } catch (error) { toast(apiErrorMessage(error), 'error') } finally { setBusy(false) }
  }

  if (isLoading || !data) return <PageLoader label="Loading staff controls" />

  return (
    <div>
      <PageHeader title={permissionsMode ? 'Permissions' : 'Staff management'} copy="Role-based access, least privilege and independent operational controls." badge={<Badge tone="neutral">{data.staff.length} staff</Badge>} action={hasPermission('staff.manage') && !permissionsMode ? <button onClick={() => setModalOpen(true)} className="btn-dark !py-2.5 !text-[10.5px]"><UserPlus className="h-3.5 w-3.5" /> Add staff</button> : undefined} />
      <Tabs active={tab} onChange={setTab} tabs={[{ key: 'staff', label: 'Staff accounts' }, { key: 'permissions', label: 'Role permissions' }]} />
      {tab === 'staff' ? (
        <div className="table-wrap"><table className="data-table"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Branch</th><th>MFA</th><th>Status</th><th>Last login</th></tr></thead><tbody>{data.staff.map((person) => <tr key={person.id}><td className="font-semibold">{person.name}<p className="text-[8.5px] text-muted">{person.staff_code}</p></td><td>{person.email}</td><td><Badge tone="neutral">{person.role?.name}</Badge></td><td>{person.branch?.name ?? '—'}</td><td>{person.two_factor_enabled ? <Badge tone="green">On</Badge> : <Badge tone="gold">Off</Badge>}</td><td><Badge tone={person.status === 'active' ? 'green' : 'red'}>{titleCase(person.status)}</Badge></td><td className="text-muted">{dateTime(person.last_login_at)}</td></tr>)}</tbody></table></div>
      ) : <RolePermissions roles={data.roles} permissions={data.permissions} />}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create staff account" footer={<><button onClick={() => setModalOpen(false)} className="btn-outline">Cancel</button><button form="staff-form" disabled={busy} className="btn-dark">{busy ? <Spinner /> : 'Create account'}</button></>}>
        <form id="staff-form" onSubmit={create} className="grid gap-3 sm:grid-cols-2">
          <Field label="Full name" className="sm:col-span-2"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required className="input" /></Field>
          <Field label="Email"><input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required className="input" /></Field>
          <Field label="Phone"><input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="input" /></Field>
          <Field label="Role"><select value={form.role_id} onChange={(e) => setForm({ ...form, role_id: e.target.value })} required className="input"><option value="">Select…</option>{data.roles.filter((role) => role.slug !== 'customer').map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}</select></Field>
          <Field label="Branch"><select value={form.branch_id} onChange={(e) => setForm({ ...form, branch_id: e.target.value })} className="input"><option value="">Unassigned</option>{data.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></Field>
          <Field label="Staff code"><input value={form.staff_code} onChange={(e) => setForm({ ...form, staff_code: e.target.value })} className="input" /></Field>
          <Field label="Temporary password" hint="Minimum 12 characters"><input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required minLength={12} className="input" /></Field>
        </form>
      </Modal>
    </div>
  )
}

function RolePermissions({ roles, permissions }: { roles: Array<Role & { permissions: Permission[] }>; permissions: Permission[] }) {
  const queryClient = useQueryClient(); const { toast } = useToast(); const { hasPermission } = useAuth()
  const [roleId, setRoleId] = useState(roles.find((role) => role.slug !== 'customer')?.id ?? roles[0]?.id)
  const role = roles.find((item) => item.id === roleId)
  const [selected, setSelected] = useState<number[]>(role?.permissions.map((permission) => permission.id) ?? [])
  useEffect(() => { setSelected(roles.find((item) => item.id === roleId)?.permissions.map((permission) => permission.id) ?? []) }, [roleId, roles])
  const groups = [...new Set(permissions.map((permission) => permission.group_name))]

  const save = async () => {
    if (!role) return
    try { await api.put(`/admin/roles/${role.id}/permissions`, { permissions: selected }); toast('Role permissions saved.', 'success'); await queryClient.invalidateQueries({ queryKey: ['admin-staff'] }) } catch (error) { toast(apiErrorMessage(error), 'error') }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[.35fr_.65fr]">
      <div className="surface p-3">{roles.map((item) => <button key={item.id} onClick={() => setRoleId(item.id)} className={`mb-1 flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-[11px] font-semibold ${roleId === item.id ? 'bg-emerald-soft text-emerald-deep' : 'text-muted hover:bg-cream'}`}><span>{item.name}</span><span className="text-[9px]">{item.permissions.length}</span></button>)}</div>
      <div className="surface p-5"><div className="flex items-center justify-between"><div><p className="text-[12px] font-bold">{role?.name}</p><p className="text-[9px] text-muted">{selected.length} permissions granted</p></div>{hasPermission('roles.manage') && <button onClick={() => void save()} className="btn-dark !py-2 !text-[10px]"><Save className="h-3 w-3" /> Save</button>}</div>
        <div className="mt-4 space-y-4">{groups.map((group) => <div key={group}><p className="mb-2 text-[8.5px] font-bold uppercase tracking-[0.15em] text-muted">{group}</p><div className="grid gap-1.5 sm:grid-cols-2">{permissions.filter((permission) => permission.group_name === group).map((permission) => <label key={permission.id} className="flex items-center gap-2 rounded-lg border px-2.5 py-2 text-[9.5px]"><input type="checkbox" checked={selected.includes(permission.id)} onChange={(e) => setSelected((current) => e.target.checked ? [...current, permission.id] : current.filter((id) => id !== permission.id))} className="accent-emerald" />{permission.name}</label>)}</div></div>)}</div>
        {role?.slug === 'super_admin' && <Callout tone="warning" title="Super administrator">This role bypasses individual permission checks by design. Assign it sparingly and protect the account with MFA.</Callout>}
      </div>
    </div>
  )
}

export function AdminSettingsPage() {
  const queryClient = useQueryClient(); const { toast } = useToast()
  const { data, isLoading } = useQuery({ queryKey: ['admin-settings'], queryFn: async () => (await api.get('/admin/settings')).data as { data: SystemSetting[]; groups: string[]; regulatory: { status: string; live_lending_enabled: boolean; compliance_gate_configured: boolean } } })
  const [values, setValues] = useState<Record<string, string>>({}); const [busy, setBusy] = useState(false)
  useEffect(() => { if (data) setValues(Object.fromEntries(data.data.map((setting) => [setting.key, setting.value ?? '']))) }, [data])
  if (isLoading || !data) return <PageLoader label="Loading system settings" />
  const groups = [...new Set(data.data.map((setting) => setting.group_name))]

  const save = async () => {
    setBusy(true)
    try { await api.put('/admin/settings', { settings: data.data.filter((setting) => !['regulatory_status', 'live_lending_enabled', 'savings_collection_enabled'].includes(setting.key)).map((setting) => ({ key: setting.key, value: setting.type === 'boolean' ? values[setting.key] === '1' || values[setting.key] === 'true' : values[setting.key] })) }); toast('Settings saved.', 'success'); await queryClient.invalidateQueries({ queryKey: ['admin-settings'] }) } catch (error) { toast(apiErrorMessage(error), 'error') } finally { setBusy(false) }
  }

  const deactivate = async () => {
    const reason = window.prompt('Reason for disabling live lending')
    if (!reason) return
    try { await api.post('/admin/settings/regulatory/deactivate', { reason }); toast('Live lending disabled.', 'success'); await queryClient.invalidateQueries({ queryKey: ['admin-settings'] }) } catch (error) { toast(apiErrorMessage(error), 'error') }
  }

  return (
    <div>
      <PageHeader title="System settings" copy="Brand, finance, compliance and AI configuration stored in the database, not hardcoded in the UI." badge={<Badge tone={data.regulatory.live_lending_enabled ? 'green' : 'gold'} dot>Regulatory: {data.regulatory.status}</Badge>} action={<button onClick={() => void save()} disabled={busy} className="btn-dark !py-2.5 !text-[10.5px]"><Save className="h-3.5 w-3.5" /> {busy ? 'Saving…' : 'Save settings'}</button>} />
      <div className="mb-4"><BiometricSettings /></div>
      <div className="mb-4 grid gap-3 lg:grid-cols-2">
        <div className="rounded-[1.1rem] border border-gold/25 bg-gold-soft/50 p-5"><div className="flex items-center gap-2"><LockKeyhole className="h-4 w-4 text-[#8a6500]" /><p className="text-[11px] font-bold">Regulatory launch control</p></div><p className="mt-2 text-[9.5px] leading-5 text-muted">Live disbursement is gated by a server-side compliance key. Ordinary settings cannot enable it. Gate configured: <strong>{data.regulatory.compliance_gate_configured ? 'yes' : 'no'}</strong>. {data.regulatory.live_lending_enabled && <button onClick={() => void deactivate()} className="ml-1 font-bold text-danger underline">Disable now</button>}</p></div>
        <div className="rounded-[1.1rem] border border-emerald/15 bg-emerald-soft/40 p-5"><div className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald" /><p className="text-[11px] font-bold">Protected keys</p></div><p className="mt-2 text-[9.5px] leading-5 text-muted">regulatory_status, live_lending_enabled and savings_collection_enabled are intentionally excluded from this form and cannot be changed through an ordinary administrator action.</p></div>
      </div>
      <div className="space-y-4">{groups.map((group) => <div key={group} className="surface p-5"><p className="mb-4 text-[10px] font-bold uppercase tracking-[0.15em] text-emerald">{titleCase(group)}</p><div className="grid gap-4 md:grid-cols-2">{data.data.filter((setting) => setting.group_name === group).map((setting) => <Field key={setting.key} label={setting.label} hint={setting.description ?? undefined}>{setting.type === 'boolean' ? <select value={values[setting.key] === '1' || values[setting.key] === 'true' ? '1' : '0'} onChange={(e) => setValues({ ...values, [setting.key]: e.target.value })} disabled={['regulatory_status', 'live_lending_enabled', 'savings_collection_enabled'].includes(setting.key)} className="input"><option value="1">Enabled</option><option value="0">Disabled</option></select> : setting.type === 'json' ? <textarea value={values[setting.key] ?? ''} onChange={(e) => setValues({ ...values, [setting.key]: e.target.value })} rows={2} className="input resize-none !text-[10.5px]" /> : <input value={values[setting.key] ?? ''} onChange={(e) => setValues({ ...values, [setting.key]: e.target.value })} className="input" disabled={['regulatory_status', 'live_lending_enabled', 'savings_collection_enabled'].includes(setting.key)} />}</Field>)}</div></div>)}</div>
    </div>
  )
}

export function AdminAssistantPage() {
  const { toast } = useToast()
  const [messages, setMessages] = useState<Array<{ role: string; content: string }>>([{ role: 'assistant', content: 'Administrator assistant. I can summarise applications, outstanding balances, overdue accounts, KYC queues and collection performance from authorised records. I cannot approve, disburse or move money.' }])
  const [input, setInput] = useState(''); const [busy, setBusy] = useState(false)
  const [token, setToken] = useState<string | null>(localStorage.getItem('bs_admin_ai_session'))
  const [insights, setInsights] = useState<Array<{ label: string; value: string | number; link: string }>>([])
  const [commands, setCommands] = useState(["Show me today's applications", 'How much is outstanding?', 'Which customers are overdue?', 'Generate this month\'s collection report', 'Find borrowers due within seven days', 'Prepare reminders for tomorrow'])

  useEffect(() => {
    void api.get('/ai/greeting', { params: { mode: 'admin', page: '/admin/assistant', returning: false } }).then((response) => {
      if (response.data?.greeting) setMessages([{ role: 'assistant', content: response.data.greeting }])
      if (response.data?.suggestions) setCommands(response.data.suggestions)
      if (response.data?.insights) setInsights(response.data.insights)
    }).catch(() => undefined)
  }, [])

  const send = async (text: string) => {
    if (!text.trim() || busy) return
    setMessages((current) => [...current, { role: 'user', content: text }]); setInput(''); setBusy(true)
    try { const response = await api.post('/ai/chat', { message: text, session_token: token, mode: 'admin', page: '/admin/assistant' }); setMessages((current) => [...current, { role: 'assistant', content: response.data.message }]); setToken(response.data.session_token); localStorage.setItem('bs_admin_ai_session', response.data.session_token) } catch (error) { toast(apiErrorMessage(error), 'error') } finally { setBusy(false) }
  }

  return (
    <div>
      <PageHeader title="AI assistant" copy="Deterministic business tools first, with an optional self-hosted model. No paid AI API is required." badge={<Badge tone="green" dot>Role-scoped</Badge>} />
      <div className="grid gap-4 lg:grid-cols-[.62fr_1.38fr]">
        <div className="surface p-5"><div className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-gold" /><p className="text-[11px] font-bold">Command suggestions</p></div><div className="mt-3 space-y-1.5">{commands.map((command) => <button key={command} onClick={() => void send(command)} className="w-full rounded-lg border bg-cream/40 px-3 py-2.5 text-left text-[10px] font-semibold hover:border-emerald/30">{command}</button>)}</div><div className="mt-5 rounded-lg bg-ink p-4"><p className="text-[9px] font-bold uppercase tracking-[0.12em] text-gold">Guardrail</p><p className="mt-2 text-[9px] leading-4 text-white/50">The assistant prepares authorised summaries only. Sensitive actions require explicit human confirmation and the controlled workflow.</p></div></div>
        <div className="surface flex min-h-[520px] flex-col overflow-hidden"><div className="flex items-center justify-between border-b bg-ink px-5 py-4 text-white"><div className="flex items-center gap-2"><img src="/brand/sandra-agent.jpg" alt="Sandra" className="h-8 w-8 rounded-full border border-gold/40 object-cover" /><div><p className="text-[11px] font-bold">Sandra · Budget S Bank</p><p className="text-[8px] text-white/45">Your operations colleague</p></div></div><Badge tone="green">Online</Badge></div><div className="flex-1 space-y-3 overflow-y-auto p-5">{insights.length > 0 && <div className="grid grid-cols-2 gap-2 rounded-xl border bg-cream/60 p-2.5">{insights.slice(0,4).map((insight) => <Link key={insight.label} to={insight.link} className="rounded-lg border bg-paper px-2.5 py-2"><p className="text-[8px] font-bold uppercase tracking-[0.1em] text-muted">{insight.label}</p><p className="mt-1 truncate text-[11px] font-bold">{insight.value}</p></Link>)}</div>}{messages.map((message, index) => <div key={index} className={`flex ${message.role === 'user' ? 'justify-end' : ''}`}><div className={`max-w-[85%] rounded-xl px-4 py-3 text-[11px] leading-5 ${message.role === 'user' ? 'bg-emerald text-white' : 'border bg-cream/60'}`}>{message.content}</div></div>)}{busy && <div className="flex items-center gap-2 text-[10px] text-muted"><Spinner /> Retrieving authorised records…</div>}</div><div className="border-t p-4"><div className="flex gap-2"><input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void send(input) }} placeholder="Ask an operational question…" className="input !py-2.5 !text-[11px]" /><button onClick={() => void send(input)} disabled={busy} className="btn-dark !px-4"><Send className="h-3.5 w-3.5" /></button></div></div></div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2 text-[8.5px] text-muted"><span className="flex items-center gap-1"><Check className="h-3 w-3 text-emerald" /> No unrestricted SQL</span><span className="flex items-center gap-1"><Check className="h-3 w-3 text-emerald" /> No BVN/NIN exposure</span><span className="flex items-center gap-1"><Check className="h-3 w-3 text-emerald" /> Customer isolation</span><span className="flex items-center gap-1"><KeyRound className="h-3 w-3 text-emerald" /> Permission checks</span></div>
    </div>
  )
}
