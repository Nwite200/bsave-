import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Copy, FileDown, Share2, X } from 'lucide-react'
import { cn } from '../lib/format'
import { shareReceiptImage, shareReceiptPdf, type ReceiptData } from '../lib/receipt'
import { useToast } from '../context/ToastContext'

export function ReceiptSheet({ open, onClose, receipt }: { open: boolean; onClose: () => void; receipt: ReceiptData | null }) {
  const { toast } = useToast()
  const [busy, setBusy] = useState<'png' | 'pdf' | null>(null)
  const [copied, setCopied] = useState('')

  if (!open || !receipt) return null

  const copy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(label)
      window.setTimeout(() => setCopied(''), 1600)
    } catch {
      toast('Could not copy.', 'error')
    }
  }

  const share = async (kind: 'png' | 'pdf') => {
    setBusy(kind)
    try {
      const result = kind === 'png' ? await shareReceiptImage(receipt) : await shareReceiptPdf(receipt)
      toast(result === 'shared' ? 'Receipt ready to share.' : kind === 'png' ? 'Receipt image downloaded.' : 'PDF receipt downloaded.', 'success')
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not export the receipt.'
      if (!/abort|cancel/i.test(message)) toast(message, 'error')
    } finally {
      setBusy(null)
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[200] flex items-end justify-center bg-ink/55 backdrop-blur-[3px] sm:items-center sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }} role="dialog" aria-modal="true" aria-label="Payment receipt">
      <div className="relative flex max-h-[94dvh] w-full max-w-[460px] flex-col overflow-hidden rounded-t-[28px] bg-cream shadow-2xl animate-rise sm:rounded-[28px]">
        <div className="flex items-center justify-between border-b border-line/80 bg-cream/95 px-4 py-3 backdrop-blur">
          <div>
            <p className="text-[13px] font-bold">Payment receipt</p>
            <p className="text-[9.5px] text-muted">Share as PNG or PDF · sandbox record</p>
          </div>
          <button onClick={onClose} className="app-icon-btn" aria-label="Close receipt"><X className="h-4 w-4" /></button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <div className="overflow-hidden rounded-[22px] border border-line bg-paper shadow-[0_18px_50px_rgba(7,40,25,0.14)]">
            <div className="relative overflow-hidden bg-[linear-gradient(132deg,#0d7f4a,#06603a_55%,#043a23)] px-5 pb-6 pt-5 text-white">
              <span className="pointer-events-none absolute -right-14 -top-16 h-48 w-48 rounded-full bg-gold/15 blur-2xl" />
              <div className="relative flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-white p-1.5"><img src="/brand/budget-save-mark.png" alt="" className="h-full w-full object-contain" /></span>
                  <div>
                    <p className="text-[11px] font-extrabold tracking-[0.12em]">BUDGET S-BANK</p>
                    <p className="text-[8px] font-bold uppercase tracking-[0.14em] text-white/50">Official payment receipt</p>
                  </div>
                </div>
                <span className="rounded-full border border-white/20 bg-white/10 px-2 py-1 text-[7.5px] font-bold uppercase tracking-[0.1em] text-[#8ef0bd]">● {receipt.status ?? 'Completed'}</span>
              </div>
              <p className="mt-5 text-[8px] font-bold uppercase tracking-[0.18em] text-white/50">Amount paid</p>
              <p className="mt-1 text-[30px] font-extrabold leading-none tracking-[-0.04em]">{receipt.amount}</p>
            </div>

            <div className="px-4 py-4">
              <p className="text-[15px] font-bold leading-tight">{receipt.title}</p>
              {receipt.subtitle && <p className="mt-0.5 text-[10px] leading-4 text-muted">{receipt.subtitle}</p>}

              {receipt.token && (
                <div className="mt-3 rounded-xl border border-gold/30 bg-gold-soft/70 px-3.5 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[8px] font-bold uppercase tracking-[0.14em] text-[#8a6500]">{receipt.categoryLabel ?? 'Prepaid token'}</p>
                    <button onClick={() => void copy(receipt.token ?? '', 'token')} className="inline-flex items-center gap-1 text-[8.5px] font-bold text-[#8a6500]">
                      {copied === 'token' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />} Copy
                    </button>
                  </div>
                  <p className="mt-1.5 break-all font-mono text-[15px] font-bold tracking-[0.06em] text-[#5f4700]">{receipt.token}</p>
                  {receipt.units && <p className="mt-1 text-[9px] text-[#8a6500]">{receipt.units} units · {receipt.rows.find((row) => row.label === 'Tariff')?.value ?? ''}</p>}
                  {receipt.tokenHelp && <p className="mt-2 border-t border-gold/20 pt-2 text-[8.5px] leading-4 text-[#715200]">{receipt.tokenHelp}</p>}
                </div>
              )}


              <div className="mt-3 divide-y divide-line/70">
                {receipt.rows.map((row) => (
                  <div key={row.label} className="flex items-start justify-between gap-4 py-2.5">
                    <span className="shrink-0 text-[9.5px] text-muted">{row.label}</span>
                    <span className="min-w-0 break-words text-right text-[10.5px] font-semibold">{row.value}</span>
                  </div>
                ))}
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-[8px] text-muted">
                <span>Ref <button onClick={() => void copy(receipt.reference, 'ref')} className="font-mono font-semibold text-ink">{receipt.reference}</button>{copied === 'ref' && <Check className="ml-1 inline h-2.5 w-2.5 text-emerald" />}</span>
                <span>{receipt.date}</span>
              </div>
              <p className="mt-2 text-[7.5px] leading-3.5 text-muted/80">{receipt.note ?? 'Sandbox payment. No real biller was credited in this simulation environment.'}</p>
              <p className="mt-2 text-center text-[7px] font-semibold uppercase tracking-[0.12em] text-muted/60">Budget S Bank · Support 0800 000 0000</p>
            </div>
          </div>
        </div>

        <div className="border-t border-line/80 bg-cream px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3">
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => void share('png')} disabled={busy !== null} className={cn('flex items-center justify-center gap-2 rounded-xl bg-emerald py-3 text-[11.5px] font-bold text-white transition active:scale-[0.98] disabled:opacity-60')}>
              <Share2 className="h-4 w-4" /> {busy === 'png' ? 'Preparing…' : 'Share receipt'}
            </button>
            <button onClick={() => void share('pdf')} disabled={busy !== null} className="flex items-center justify-center gap-2 rounded-xl border border-line bg-paper py-3 text-[11.5px] font-bold text-ink transition active:scale-[0.98] disabled:opacity-60">
              <FileDown className="h-4 w-4" /> {busy === 'pdf' ? 'Preparing…' : 'PDF'}
            </button>
          </div>
          <p className="mt-2 text-center text-[8.5px] leading-4 text-muted">On your phone this opens the share sheet for WhatsApp, email or saving.</p>
        </div>
      </div>
    </div>,
    document.body,
  )
}
