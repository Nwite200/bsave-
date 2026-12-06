import { useEffect, useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Calculator, Plus, Search } from 'lucide-react'
import { api, apiErrorMessage } from '../../lib/api'
import { money, percent, titleCase } from '../../lib/format'
import type { LoanProduct, Quote } from '../../types'
import { Badge, Callout, Field, Modal, PageHeader, PageLoader, Spinner, StatusBadge } from '../../components/UI'
import { useToast } from '../../context/ToastContext'

export function AdminProductsPage() {
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const [modalOpen, setModalOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({ name: '', category: 'personal', description: '', min_amount: '20000', max_amount: '500000', min_duration_months: '3', max_duration_months: '12', monthly_interest_rate: '0.06', insurance_rate: '0.05', annual_charge_rate: '0.05', security_deposit_rate: '0.10', requires_guarantor: false, is_active: true })
  const { data, isLoading } = useQuery({ queryKey: ['admin-products'], queryFn: async () => (await api.get('/admin/products')).data as { data: LoanProduct[]; compliance_note: string } })

  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true)
    try {
      await api.post('/admin/products', { ...form, min_amount: Number(form.min_amount), max_amount: Number(form.max_amount), min_duration_months: Number(form.min_duration_months), max_duration_months: Number(form.max_duration_months), monthly_interest_rate: Number(form.monthly_interest_rate), insurance_rate: Number(form.insurance_rate), annual_charge_rate: Number(form.annual_charge_rate), security_deposit_rate: Number(form.security_deposit_rate) })
      toast('Product created. Pricing remains pending legal review.', 'success')
      setModalOpen(false)
      await queryClient.invalidateQueries({ queryKey: ['admin-products'] })
    } catch (error) { toast(apiErrorMessage(error), 'error') } finally { setBusy(false) }
  }

  const toggle = async (product: LoanProduct) => {
    try { await api.post(`/admin/products/${product.id}/toggle`); toast('Product status updated.', 'success'); await queryClient.invalidateQueries({ queryKey: ['admin-products'] }) } catch (error) { toast(apiErrorMessage(error), 'error') }
  }

  return (
    <div>
      <PageHeader title="Loan products" copy="Pricing changes apply to future applications only. Every approved loan retains its immutable pricing snapshot." badge={<Badge tone="gold" dot>Legal review required</Badge>} action={<button onClick={() => setModalOpen(true)} className="btn-dark !py-2.5 !text-[10.5px]"><Plus className="h-3.5 w-3.5" /> New product</button>} />
      <Callout tone="warning" title="Pricing is not commercial until reviewed">Default rates are 6% monthly simple interest, 5% insurance once, a prorated 5% annual charge and a refundable 10% deposit. Legal and consumer-protection review must be completed before activation.</Callout>
      {isLoading ? <PageLoader /> : (
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {data?.data.map((product) => <div key={product.id} className="surface p-5"><div className="flex items-start justify-between gap-3"><div><p className="text-[9px] font-bold uppercase tracking-[0.12em] text-emerald">{titleCase(product.category)}</p><p className="mt-1 text-[15px] font-bold">{product.name}</p><p className="mt-1 text-[10px] text-muted">{product.description}</p></div><StatusBadge status={product.is_active ? 'active' : 'closed'} /></div><div className="mt-4 grid grid-cols-2 gap-2">{[['Amount', `${money(product.min_amount)} – ${money(product.max_amount)}`], ['Duration', `${product.min_duration_months}–${product.max_duration_months} months`], ['Interest', `${percent(Number(product.monthly_interest_rate) * 100)} / month`], ['Deposit', percent(Number(product.security_deposit_rate) * 100)]].map(([label, value]) => <div key={label} className="rounded-lg bg-cream p-2.5"><p className="text-[8px] uppercase tracking-[0.1em] text-muted">{label}</p><p className="mt-1 text-[10px] font-semibold">{value}</p></div>)}</div><div className="mt-4 flex items-center justify-between border-t pt-3"><span className="text-[9px] text-muted">{product.requires_guarantor ? 'Guarantor required' : 'No guarantor'}</span><button onClick={() => void toggle(product)} className="text-[9.5px] font-bold text-emerald">{product.is_active ? 'Deactivate' : 'Activate'}</button></div></div>)}
        </div>
      )}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create loan product" width="max-w-2xl" footer={<><button onClick={() => setModalOpen(false)} className="btn-outline">Cancel</button><button form="product-form" disabled={busy} className="btn-dark">{busy ? <Spinner /> : 'Create product'}</button></>}>
        <form id="product-form" onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
          <Field label="Product name" className="sm:col-span-2"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required className="input" /></Field>
          <Field label="Category"><select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="input"><option value="personal">Personal</option><option value="business">Business</option></select></Field>
          <Field label="Requires guarantor"><select value={form.requires_guarantor ? '1' : '0'} onChange={(e) => setForm({ ...form, requires_guarantor: e.target.value === '1' })} className="input"><option value="0">No</option><option value="1">Yes</option></select></Field>
          <Field label="Minimum amount"><input type="number" value={form.min_amount} onChange={(e) => setForm({ ...form, min_amount: e.target.value })} className="input" /></Field><Field label="Maximum amount"><input type="number" value={form.max_amount} onChange={(e) => setForm({ ...form, max_amount: e.target.value })} className="input" /></Field>
          <Field label="Min months"><input type="number" value={form.min_duration_months} onChange={(e) => setForm({ ...form, min_duration_months: e.target.value })} className="input" /></Field><Field label="Max months"><input type="number" value={form.max_duration_months} onChange={(e) => setForm({ ...form, max_duration_months: e.target.value })} className="input" /></Field>
          <Field label="Monthly interest (decimal)"><input type="number" step="0.0001" value={form.monthly_interest_rate} onChange={(e) => setForm({ ...form, monthly_interest_rate: e.target.value })} className="input" /></Field><Field label="Insurance rate"><input type="number" step="0.0001" value={form.insurance_rate} onChange={(e) => setForm({ ...form, insurance_rate: e.target.value })} className="input" /></Field>
          <Field label="Annual charge rate"><input type="number" step="0.0001" value={form.annual_charge_rate} onChange={(e) => setForm({ ...form, annual_charge_rate: e.target.value })} className="input" /></Field><Field label="Security deposit rate"><input type="number" step="0.0001" value={form.security_deposit_rate} onChange={(e) => setForm({ ...form, security_deposit_rate: e.target.value })} className="input" /></Field>
          <Field label="Description" className="sm:col-span-2"><textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} className="input resize-none" /></Field>
        </form>
      </Modal>
    </div>
  )
}

export function AdminCalculatorPage() {
  const [products, setProducts] = useState<LoanProduct[]>([])
  const [productId, setProductId] = useState<number | undefined>()
  const [amount, setAmount] = useState(100000)
  const [months, setMonths] = useState(6)
  const [quote, setQuote] = useState<Quote | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    void api.get('/admin/products').then((response) => {
      const list = response.data.data as LoanProduct[]
      setProducts(list)
      if (list[0]) setProductId(list[0].id)
    })
  }, [])

  const calculate = async () => {
    setBusy(true); setError('')
    try { const response = await api.post('/admin/calculator/quote', { loan_product_id: productId, principal: amount, duration_months: months }); setQuote(response.data.data as Quote) } catch (err) { setError(apiErrorMessage(err)) } finally { setBusy(false) }
  }

  return (
    <div>
      <PageHeader title="Administrative calculator" copy="Identical backend engine, decimal-safe arithmetic and the same immutable pricing configuration used by applications." badge={<Badge tone="green" dot>Shared service</Badge>} />
      <div className="grid gap-4 lg:grid-cols-[.8fr_1.2fr]">
        <div className="surface p-5 sm:p-6"><div className="space-y-4"><Field label="Product"><select value={productId ?? ''} onChange={(e) => setProductId(Number(e.target.value))} className="input">{products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}</select></Field><Field label="Principal"><input type="number" value={amount} onChange={(e) => setAmount(Number(e.target.value))} className="input" /></Field><Field label="Duration (months)"><input type="number" value={months} onChange={(e) => setMonths(Number(e.target.value))} className="input" /></Field><button onClick={() => void calculate()} disabled={busy || !productId} className="btn-dark w-full">{busy ? <Spinner /> : <><Calculator className="h-3.5 w-3.5" /> Calculate</>}</button>{error && <p className="text-[10px] text-danger">{error}</p>}</div></div>
        <div className="space-y-4">{quote ? <><div className="surface p-5"><div className="grid gap-2 sm:grid-cols-2">{[['Interest', quote.interest_amount], ['Insurance', quote.insurance_amount], ['Annual charge', quote.annual_charge_amount], ['Total cost', quote.total_cost], ['Total repayment', quote.total_repayment], ['Security deposit', quote.security_deposit_amount], ['Monthly', quote.monthly_instalment], ['Net disbursement', quote.net_disbursement]].map(([label, value]) => <div key={label} className="rounded-lg bg-cream p-3"><p className="text-[8px] uppercase tracking-[0.1em] text-muted">{label}</p><p className="mt-1 text-[13px] font-bold">{money(value)}</p></div>)}</div></div><div className="surface overflow-hidden"><div className="border-b px-5 py-4"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Schedule</p></div><div className="overflow-x-auto"><table className="data-table"><thead><tr><th>#</th><th>Due</th><th>Principal</th><th>Interest</th><th>Charges</th><th>Total</th></tr></thead><tbody>{quote.schedule.map((row) => <tr key={row.installment_no}><td>{row.installment_no}</td><td>{row.due_date}</td><td>{money(row.principal_due)}</td><td>{money(row.interest_due)}</td><td>{money(Number(row.insurance_due) + Number(row.annual_charge_due))}</td><td className="font-bold">{money(row.total_due)}</td></tr>)}</tbody></table></div></div></> : <div className="surface flex min-h-[280px] items-center justify-center p-6"><div className="text-center"><Search className="mx-auto h-6 w-6 text-muted" /><p className="mt-3 text-[12px] font-semibold">Enter a quote to inspect the schedule</p><p className="mt-1 text-[10px] text-muted">No values are hardcoded; the API returns the calculation.</p></div></div>}</div>
      </div>
    </div>
  )
}
