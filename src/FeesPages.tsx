import { useMemo, useRef, useState, type FormEvent, type SyntheticEvent } from 'react'
import { AlertTriangle, ArrowLeft, Banknote, FileText, Layers, Plus, Search, Trash2, Wallet, X, type LucideIcon } from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'
import type { SchoolUser } from './mockData'
import type { Student } from './studentData'
import {
  canMutateFeeData,
  getFeeAgingBuckets,
  getFeeInvoices,
  getFeeMetrics,
  type FeeAccessUser,
  type FeeInvoiceCreationInput,
  type FeeInvoiceView,
  type FeePayment,
  type FeePaymentSubmission,
  type FeeState,
  type PaymentMethod,
} from './feeData'
import { RecordActionMenu, DestructiveActionModal } from './components/RecordActionControls'
import { InvoiceEditModal } from './components/InvoiceEditModal'
import { WhatsAppComposer } from './components/WhatsAppComposer'
import { createBulkFeeInvoices, updateFeeInvoice, voidFeeInvoice, voidFeePayment } from './services/fees'
import { exportToCsv } from './services/buddyExport'
import { formatRpcErrorMessage } from './utils/errorMapping'
import { compareClassNames, compareNaturalText } from './utils/sortOrder'
import { addCalendarDays, schoolDateKey, schoolMonthKey } from './utils/schoolTimezone'

type FeesPagesProps = {
  user: FeeAccessUser & { name: string }
  students: Student[]
  feeState: FeeState
  feeLoading: boolean
  feeError: string
  schoolUsers: SchoolUser[]
  onRecordPayment: (payment: FeePaymentSubmission) => Promise<boolean>
  onCreateInvoice?: (invoice: FeeInvoiceCreationInput) => Promise<boolean>
  onRetry: () => void
  onRefresh?: () => void | Promise<unknown>
}

const paymentMethods: PaymentMethod[] = ['Cash', 'Bank Transfer', 'Card', 'Online']

function schoolDateAfterDays(timeZone: string | null | undefined, days: number): string {
  return addCalendarDays(schoolDateKey(timeZone), days)
}

export function FeesPage(props: FeesPagesProps) {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [month, setMonth] = useState(() => schoolMonthKey(props.user.schoolTimezone))
  const [classFilter, setClassFilter] = useState('')
  const [sectionFilter, setSectionFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [showBulkCreateModal, setShowBulkCreateModal] = useState(false)

  const allInvoices = useMemo(
    () => getFeeInvoices(props.feeState, props.students, props.user).filter((invoice) => !invoice.voidedAt),
    [props.feeState, props.students, props.user],
  )

  const [page, setPage] = useState(1)
  const pageSize = 50

  const filteredInvoices = useMemo(() => {
    const q = query.trim().toLowerCase()
    return allInvoices.filter((invoice) => {
      const student = invoice.student
      const matchesQuery = !q || [
        `${student.firstName} ${student.lastName}`,
        student.studentId,
        student.className,
      ].join(' ').toLowerCase().includes(q)
      return matchesQuery &&
        (!month || invoice.month === month) &&
        (!classFilter || student.className === classFilter) &&
        (!sectionFilter || student.section === sectionFilter) &&
        (!statusFilter || invoice.status === statusFilter)
    }).sort((left, right) =>
      right.month.localeCompare(left.month) ||
      compareClassNames(left.student.className, right.student.className) ||
      compareNaturalText(left.student.section, right.student.section) ||
      compareNaturalText(left.student.studentId, right.student.studentId) ||
      compareNaturalText(left.student.firstName, right.student.firstName),
    )
  }, [allInvoices, query, month, classFilter, sectionFilter, statusFilter])

  const totalPages = Math.ceil(filteredInvoices.length / pageSize) || 1
  const currentPage = Math.min(page, totalPages)
  const paginatedInvoices = useMemo(() => {
    const start = (currentPage - 1) * pageSize
    return filteredInvoices.slice(start, start + pageSize)
  }, [filteredInvoices, currentPage, pageSize])

  if (props.feeLoading) return <FeesLoadingState />
  if (props.feeError) return <FeesErrorState error={props.feeError} onRetry={props.onRetry} />

  const months = [...new Set(allInvoices.map((invoice) => invoice.month))].sort().reverse()
  const classes = [...new Set(allInvoices.map((invoice) => invoice.student.className))].sort(compareClassNames)
  const sections = [...new Set(allInvoices
    .filter((invoice) => !classFilter || invoice.student.className === classFilter)
    .map((invoice) => invoice.student.section))].sort(compareNaturalText)

  const overdueExport = filteredInvoices.filter((invoice) => invoice.status === 'Overdue')
  const metrics = getFeeMetrics(filteredInvoices)
  const overdueInvoices = allInvoices
    .filter((invoice) => invoice.overdueDays > 0)
    .sort((left, right) => right.overdueDays - left.overdueDays)
    .slice(0, 5)
  const aging = getFeeAgingBuckets(allInvoices)

  return (
    <section className="fees-page">
      <div className="fees-page-heading">
        <div>
          <h1>Fees &amp; Collections</h1>
          <p>Create fee invoices, track outstanding balances, and record payments received.</p>
        </div>
        <div className="fees-heading-actions">
          <button type="button" className="secondary-button small-button" disabled={!overdueExport.length} onClick={() => exportToCsv({
            title: 'Overdue Fees',
            filename: `overdue-fees-${schoolDateKey(props.user.schoolTimezone)}`,
            columns: ['Student ID', 'Student', 'Campus', 'Class', 'Section', 'Period', 'Due date', 'Outstanding'],
            rows: overdueExport.map(({ student, month, dueDate, outstandingAmount }) => [
              student.studentId, `${student.firstName} ${student.lastName}`, student.campus, student.className,
              student.section, month, dueDate, outstandingAmount,
            ]),
          })}>Download Filtered Overdue Fees</button>
          <button
            type="button"
            className="secondary-button small-button"
            onClick={() => navigate('/statements/account')}
          >
            <FileText size={16} /> Account Statement
          </button>
          {canMutateFeeData(props.user) && props.onCreateInvoice ? (
            <>
              <button
                type="button"
                className="secondary-button small-button"
                onClick={() => setShowBulkCreateModal(true)}
              >
                <Layers size={16} /> Bulk Create by Class
              </button>
              <button
                type="button"
                className="primary-button small-button"
                onClick={() => setShowCreateModal(true)}
              >
                <Plus size={16} /> Create Invoice
              </button>
            </>
          ) : null}
        </div>
      </div>

      <div className="help-banner">
        <strong>Helpful tip:</strong> Outstanding and overdue balances are shown here.
      </div>

      <div className="fees-filters" aria-label="Fee filters">
        <label>Month<select value={month} onChange={(event) => setMonth(event.target.value)}>
          <option value="">All months</option>
          {months.map((item) => <option key={item} value={item}>{formatMonth(item)}</option>)}
        </select></label>
        <label>Class<select value={classFilter} onChange={(event) => {
          setClassFilter(event.target.value)
          setSectionFilter('')
        }}><option value="">All classes</option>{classes.map((item) => <option key={item}>{item}</option>)}</select></label>
        <label>Section<select value={sectionFilter} onChange={(event) => setSectionFilter(event.target.value)}><option value="">All sections</option>{sections.map((item) => <option key={item}>{item}</option>)}</select></label>
        <label>Status<select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="">All statuses</option>{['Paid', 'Partially Paid', 'Pending', 'Overdue'].map((item) => <option key={item}>{item}</option>)}</select></label>
      </div>

      <div className="fees-summary-grid">
        <FeeMetric label="Expected" value={formatCurrency(metrics.expected)} icon={FileText} tone="blue" />
        <FeeMetric label="Collected" value={formatCurrency(metrics.collected)} icon={Banknote} tone="green" />
        <FeeMetric label="Outstanding" value={formatCurrency(metrics.outstanding)} icon={Wallet} tone="purple" />
        <FeeMetric label="Overdue" value={formatCurrency(metrics.overdue)} icon={AlertTriangle} tone="amber" />
      </div>

      <div className="fees-overview-grid">
        <section className="fees-panel">
          <div className="fees-panel-heading">
            <div><h2>Fee accounts</h2><p>{filteredInvoices.length} records for {month ? formatMonth(month) : 'all months'}</p></div>
            <label className="fees-search"><Search size={16} /><input aria-label="Search fee records" placeholder="Search student, ID, or class" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
          </div>
          {filteredInvoices.length ? (
            <>
              <FeeInvoiceTable invoices={paginatedInvoices} user={props.user} onView={(id) => navigate(`/fees/${encodeURIComponent(id)}`)} />
              {totalPages > 1 && (
                <div className="pagination-bar" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '16px', gap: '12px' }}>
                  <button
                    type="button"
                    className="secondary-button compact-button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </button>
                  <span className="student-muted" style={{ fontSize: '0.875rem' }}>
                    Page {page} of {totalPages} ({filteredInvoices.length} records)
                  </span>
                  <button
                    type="button"
                    className="secondary-button compact-button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    Next
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="fees-empty"><div className="fees-empty-icon"><Wallet size={20} /></div><strong>{allInvoices.length === 0 ? 'No invoices or payments yet.' : 'No fee records found for this period.'}</strong><p>{allInvoices.length === 0 ? 'Fee invoices and payments will appear here once recorded.' : 'Try another month or adjust your filters.'}</p></div>
          )}
        </section>

        <aside className="fees-side-column">
          <section className="fees-panel aging-panel">
            <div className="fees-panel-heading"><div><h2>Overdue aging</h2><p>Outstanding balances by age</p></div></div>
            <div className="aging-list">
              {Object.entries(aging).map(([label, bucket]) => (
                <div key={label}><span>{label}<small>{bucket.count} {bucket.count === 1 ? 'account' : 'accounts'}</small></span><strong>{formatCurrency(bucket.amount)}</strong></div>
              ))}
            </div>
          </section>
          <section className="fees-panel attention-panel">
            <div className="fees-panel-heading"><div><h2>Needs attention</h2><p>Up to 5 overdue accounts</p></div></div>
            {overdueInvoices.length ? (
              <div className="fee-attention-list">
                {overdueInvoices.map((invoice) => (
                  <article key={invoice.id}>
                    <div className="fee-attention-copy"><span className={`attention-level ${attentionLevel(invoice)}`}>{attentionLevel(invoice)}</span><strong>{invoice.student.firstName} {invoice.student.lastName}</strong><span>{formatCurrency(invoice.outstandingAmount)} overdue {invoice.overdueDays} days</span></div>
                    <div className="fee-attention-actions">
                      <button type="button" className="text-button" onClick={() => navigate(`/fees/${encodeURIComponent(invoice.studentId)}`)}>View Student</button>
                      {canMutateFeeData(props.user) ? <ReminderButton invoice={invoice} onPrepare={() => navigate(`/communication?studentId=${encodeURIComponent(invoice.studentId)}&sourceType=FEE&sourceId=${encodeURIComponent(invoice.id)}`)} /> : null}
                    </div>
                  </article>
                ))}
              </div>
            ) : <p className="student-muted">{allInvoices.length === 0 ? 'No overdue accounts.' : 'All fees are up to date.'}</p>}
          </section>
        </aside>
      </div>

      {showCreateModal && props.onCreateInvoice ? (
        <CreateInvoiceModal
          isOpen={showCreateModal}
          onClose={() => setShowCreateModal(false)}
          students={props.students}
          timeZone={props.user.schoolTimezone}
          onCreate={props.onCreateInvoice}
        />
      ) : null}

      {showBulkCreateModal ? (
        <BulkCreateInvoiceModal
          isOpen={showBulkCreateModal}
          onClose={() => setShowBulkCreateModal(false)}
          students={props.students}
          existingInvoices={allInvoices}
          timeZone={props.user.schoolTimezone}
          onCompleted={() => props.onRefresh?.()}
        />
      ) : null}
    </section>
  )
}

export function FeeStudentDetailPage(props: FeesPagesProps) {
  const navigate = useNavigate()
  const { studentId = '' } = useParams()
  const [activeInvoiceId, setActiveInvoiceId] = useState('')
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [editingInvoice, setEditingInvoice] = useState<FeeInvoiceView | null>(null)
  const [voidingInvoice, setVoidingInvoice] = useState<FeeInvoiceView | null>(null)
  const [voidingPayment, setVoidingPayment] = useState<FeePayment | null>(null)
  const [actionError, setActionError] = useState('')

  const invoices = useMemo(
    () => getFeeInvoices(props.feeState, props.students, props.user).filter((invoice) => invoice.studentId === studentId && !invoice.voidedAt),
    [props.feeState, props.students, props.user, studentId],
  )

  if (props.feeLoading) return <FeesLoadingState />
  if (props.feeError) return <FeesErrorState error={props.feeError} onRetry={props.onRetry} />
  if (!invoices.length) {
    return <section className="fees-not-found"><div className="fees-empty-icon"><Wallet size={20} /></div><h1>Fee record not found</h1><p>This student may not have fee records in your authorized access.</p><button type="button" className="secondary-button small-button" onClick={() => navigate('/fees')}><ArrowLeft size={15} /> Back to Fees</button></section>
  }

  const student = invoices[0].student
  const metrics = getFeeMetrics(invoices)
  const invoice = invoices.find((item) => item.id === activeInvoiceId) ?? invoices.find((item) => item.outstandingAmount > 0) ?? invoices[0]
  const payments = props.feeState.payments
    .filter((payment) => !payment.voidedAt && invoices.some((item) => item.id === payment.invoiceId))
    .sort((left, right) => right.date.localeCompare(left.date))
  const principalReadOnly = props.user.role === 'principal'

  const handleUpdateInvoice = async (payload: {
    invoiceId: string
    dueDate: string
    lineItems: Array<{ label: string; amount: number }>
    reason: string
  }) => {
    setActionError('')
    await updateFeeInvoice(props.students, payload)
    if (props.onRefresh) await props.onRefresh()
  }

  const handleVoidInvoice = async (reason: string) => {
    if (!voidingInvoice) return
    setActionError('')
    try {
      await voidFeeInvoice(props.students, { invoiceId: voidingInvoice.id, reason })
      if (props.onRefresh) await props.onRefresh()
    } catch (err) {
      setActionError(formatRpcErrorMessage(err))
    }
  }

  const handleVoidPayment = async (reason: string) => {
    if (!voidingPayment) return
    setActionError('')
    try {
      await voidFeePayment(props.students, { paymentId: voidingPayment.id, reason })
      if (props.onRefresh) await props.onRefresh()
    } catch (err) {
      setActionError(formatRpcErrorMessage(err))
    }
  }

  const canMutate = canMutateFeeData(props.user)

  return (
    <section className="fees-page fee-detail-page">
      <button type="button" className="back-link" onClick={() => navigate('/fees')}><ArrowLeft size={16} /> Fees &amp; Collections</button>
      {actionError ? <p className="fee-form-error" role="alert" style={{ marginBottom: '12px' }}>{actionError}</p> : null}
      <div className="fees-page-heading detail-heading">
        <div><h1>{student.firstName} {student.lastName}</h1><p>{student.studentId} <span>·</span> {student.className}-{student.section}</p></div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <span className="fee-role-note">{principalReadOnly ? 'Read-only overview' : 'Authorized fee record'}</span>
          {canMutate && props.onCreateInvoice ? (
            <button
              type="button"
              className="primary-button small-button"
              onClick={() => setShowCreateModal(true)}
            >
              <Plus size={15} /> Create Invoice
            </button>
          ) : null}
        </div>
      </div>

      {actionError ? <p className="communication-feedback error" role="alert">{actionError}</p> : null}

      <div className="fees-summary-grid detail-metrics">
        <FeeMetric label="Total expected" value={formatCurrency(metrics.expected)} icon={FileText} tone="blue" />
        <FeeMetric label="Total paid" value={formatCurrency(metrics.collected)} icon={Banknote} tone="green" />
        <FeeMetric label="Outstanding" value={formatCurrency(metrics.outstanding)} icon={Wallet} tone="purple" />
        <FeeMetric label="Overdue" value={formatCurrency(metrics.overdue)} icon={AlertTriangle} tone="amber" />
      </div>

      <div className="fee-detail-grid">
        <div className="fee-detail-main">
          <section className="fees-panel">
            <div className="fees-panel-heading">
              <div><h2>Monthly fee items</h2><p>Choose an invoice to review or record a payment.</p></div>
            </div>
            <div className="fee-invoice-list">
              {invoices.map((item) => (
                <div key={item.id} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <button type="button" style={{ flex: 1 }} className={`fee-invoice-option ${invoice.id === item.id ? 'selected' : ''}`} onClick={() => setActiveInvoiceId(item.id)}>
                    <span><strong>{formatMonth(item.month)}</strong><small>Due {formatDate(item.dueDate)}</small></span>
                    <span><strong>{formatCurrency(item.outstandingAmount)}</strong><small className={`fee-status-badge ${statusClass(item.status)}`}>{item.status}</small></span>
                  </button>
                  {item.outstandingAmount > 0 ? (
                    <WhatsAppComposer
                      student={student}
                      user={props.user}
                      initialTemplate="Fee Reminder"
                      buttonLabel="WhatsApp"
                      context={{ fee: { outstandingAmount: item.outstandingAmount, dueDate: item.dueDate } }}
                    />
                  ) : null}
                  {canMutate && !item.voidedAt && (
                    <RecordActionMenu
                      actions={[
                        ...(item.paidAmount === 0 ? [{
                          label: 'Edit Invoice',
                          onClick: () => setEditingInvoice(item),
                        }] : []),
                        ...(item.paidAmount === 0 ? [{
                          label: 'Cancel Invoice',
                          danger: true,
                          onClick: () => setVoidingInvoice(item),
                        }] : []),
                      ]}
                    />
                  )}
                </div>
              ))}
            </div>
            <div className="fee-line-items">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 style={{ margin: 0 }}>{formatMonth(invoice.month)} breakdown</h3>
                {invoice.voidedAt ? <span style={{ color: '#dc2626', fontWeight: 600, fontSize: '13px' }}>CANCELLED: {invoice.voidReason || 'No reason specified'}</span> : null}
              </div>
              {invoice.lineItems.map((item) => <div key={item.id}><span>{item.label}</span><strong>{formatCurrency(item.amount)}</strong></div>)}
              <div className="fee-line-total"><span>Total</span><strong>{formatCurrency(invoice.totalAmount)}</strong></div>
            </div>
          </section>

          {canMutate && !invoice.voidedAt && invoice.outstandingAmount > 0 ? <PaymentForm key={invoice.id} invoice={invoice} timeZone={props.user.schoolTimezone} onRecord={props.onRecordPayment} /> : null}
        </div>

        <section className="fees-panel payment-history-panel">
          <div className="fees-panel-heading"><div><h2>Payment history</h2><p>Recorded transactions for this student</p></div></div>
          {payments.length ? <div className="payment-history-list">
            {payments.map((payment) => (
              <div key={payment.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', paddingBottom: '8px' }}>
                <div style={{ flex: 1 }}>
                  <PaymentRow payment={payment} users={props.schoolUsers} />
                  {payment.voidedAt && <small style={{ color: '#dc2626', display: 'block', marginTop: '2px' }}>CANCELLED: {payment.voidReason || 'No reason specified'}</small>}
                </div>
                {canMutate && !payment.voidedAt && (
                  <RecordActionMenu
                    actions={[{
                      label: 'Cancel Payment',
                      danger: true,
                      onClick: () => setVoidingPayment(payment),
                    }]}
                  />
                )}
              </div>
            ))}
          </div> : <p className="student-muted">No payments have been recorded yet.</p>}
        </section>
      </div>

      {editingInvoice && (
        <InvoiceEditModal
          isOpen={Boolean(editingInvoice)}
          invoice={editingInvoice}
          onClose={() => setEditingInvoice(null)}
          onSave={handleUpdateInvoice}
        />
      )}

      {voidingInvoice && (
        <DestructiveActionModal
          isOpen={Boolean(voidingInvoice)}
          title="Cancel Fee Invoice"
          prompt="Are you sure you want to cancel this invoice? It will remain in invoice history but will no longer be active."
          confirmLabel="Cancel Invoice"
          danger
          onClose={() => setVoidingInvoice(null)}
          onConfirm={handleVoidInvoice}
        />
      )}

      {voidingPayment && (
        <DestructiveActionModal
          isOpen={Boolean(voidingPayment)}
          title="Cancel Fee Payment"
          prompt="Are you sure you want to cancel this payment? It will remain in payment history but will no longer be counted."
          confirmLabel="Cancel Payment"
          danger
          onClose={() => setVoidingPayment(null)}
          onConfirm={handleVoidPayment}
        />
      )}

      {showCreateModal && props.onCreateInvoice ? (
        <CreateInvoiceModal
          isOpen={showCreateModal}
          onClose={() => setShowCreateModal(false)}
          students={props.students}
          timeZone={props.user.schoolTimezone}
          defaultStudentId={student.id}
          onCreate={props.onCreateInvoice}
        />
      ) : null}
    </section>
  )
}

function FeeInvoiceTable({ invoices, user, onView }: {
  invoices: FeeInvoiceView[]
  user: FeeAccessUser
  onView: (id: string) => void
}) {
  return (
    <>
      <div className="fee-table-wrap">
        <table className="fee-table">
          <thead><tr><th>Student</th><th>Class</th><th>Expected</th><th>Paid</th><th>Outstanding</th><th>Due date</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>{invoices.map((invoice) => <tr key={invoice.id}>
            <td><strong>{invoice.student.firstName} {invoice.student.lastName}</strong><small>{invoice.student.studentId}</small></td>
            <td>{invoice.student.className}-{invoice.student.section}</td>
            <td>{formatCurrency(invoice.totalAmount)}</td><td>{formatCurrency(invoice.paidAmount)}</td><td>{formatCurrency(invoice.outstandingAmount)}</td><td>{invoice.status === 'Paid' ? '—' : formatDate(invoice.dueDate)}</td>
            <td><span className={`fee-status-badge ${statusClass(invoice.status)}`}>{invoice.status}</span></td>
            <td>
              <div className="fee-whatsapp-actions">
                <button type="button" className="text-button" onClick={() => onView(invoice.studentId)}>View</button>
                {invoice.outstandingAmount > 0 ? (
                  <WhatsAppComposer
                    student={invoice.student}
                    user={user}
                    initialTemplate="Fee Reminder"
                    buttonLabel="WhatsApp"
                    context={{ fee: { outstandingAmount: invoice.outstandingAmount, dueDate: invoice.dueDate } }}
                  />
                ) : null}
              </div>
            </td>
          </tr>)}</tbody>
        </table>
      </div>
      <div className="fee-mobile-list">{invoices.map((invoice) => <article className="fee-mobile-card" key={invoice.id}>
        <div className="fee-mobile-card-heading"><span><strong>{invoice.student.firstName} {invoice.student.lastName}</strong><small>{invoice.student.studentId} · {invoice.student.className}-{invoice.student.section}</small></span><span className={`fee-status-badge ${statusClass(invoice.status)}`}>{invoice.status}</span></div>
        <div className="fee-mobile-values"><span>Expected<strong>{formatCurrency(invoice.totalAmount)}</strong></span><span>Paid<strong>{formatCurrency(invoice.paidAmount)}</strong></span><span>Outstanding<strong>{formatCurrency(invoice.outstandingAmount)}</strong></span><span>Due date<strong>{invoice.status === 'Paid' ? '—' : formatDate(invoice.dueDate)}</strong></span></div>
        <div className="fee-mobile-actions">
          <button type="button" className="secondary-button small-button" onClick={() => onView(invoice.studentId)}>View fee details</button>
          {invoice.outstandingAmount > 0 ? (
            <WhatsAppComposer
              student={invoice.student}
              user={user}
              initialTemplate="Fee Reminder"
              buttonLabel="WhatsApp reminder"
              context={{ fee: { outstandingAmount: invoice.outstandingAmount, dueDate: invoice.dueDate } }}
            />
          ) : null}
        </div>
      </article>)}</div>
    </>
  )
}

function PaymentForm({ invoice, timeZone, onRecord }: {
  invoice: FeeInvoiceView
  timeZone?: string | null
  onRecord: (payment: FeePaymentSubmission) => Promise<boolean>
}) {
  const currentDate = schoolDateKey(timeZone)
  const [amount, setAmount] = useState(String(invoice.outstandingAmount))
  const [date, setDate] = useState(() => currentDate)
  const [method, setMethod] = useState<PaymentMethod>('Cash')
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const idempotencyKey = useRef('')

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submitting) return
    setError('')
    setSuccess('')
    setSubmitting(true)
    if (!idempotencyKey.current) {
      idempotencyKey.current = `payment-${invoice.id}-${Date.now()}-${Math.random()}`
    }
    try {
      const saved = await onRecord({
        invoiceId: invoice.id,
        amount: Number(amount),
        date,
        method,
        reference,
        note,
        idempotencyKey: idempotencyKey.current,
      })
      if (!saved) {
        setError('Payment could not be recorded. Review the payment details and try again.')
        return
      }
      setSuccess('Payment recorded successfully.')
      setAmount('')
      setReference('')
      setNote('')
      idempotencyKey.current = ''
    } catch {
      setError('Payment could not be recorded. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="fees-panel payment-form-panel">
      <div className="fees-panel-heading"><div><h2>Record a received payment</h2><p>Balance due: <strong>{formatCurrency(invoice.outstandingAmount)}</strong></p></div></div>
      <form className="fee-payment-form" onSubmit={handleSubmit}>
        <label>Amount<input type="number" min="0.01" max={invoice.outstandingAmount} step="0.01" required value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
        <label>Payment date<input type="date" max={currentDate} required value={date} onChange={(event) => setDate(event.target.value)} /></label>
        <label>Payment method<select required value={method} onChange={(event) => setMethod(event.target.value as PaymentMethod)}>{paymentMethods.map((item) => <option key={item}>{item}</option>)}</select></label>
        <label>Reference number<input value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Optional" /></label>
        <label className="fee-note-field">Note <span>(optional)</span><textarea rows={3} value={note} onChange={(event) => setNote(event.target.value)} /></label>
        {error ? <p className="fee-form-error" role="alert">{error}</p> : null}
        {success ? <p className="fee-form-success" role="status">{success}</p> : null}
        <button type="submit" className="primary-button" disabled={submitting}>{submitting ? 'Recording…' : 'Record Payment'}</button>
      </form>
    </section>
  )
}

function ReminderButton({ onPrepare }: { invoice: FeeInvoiceView; onPrepare: () => void }) {
  return <button type="button" className="text-button" onClick={onPrepare}>Prepare Reminder</button>
}

function PaymentRow({ payment, users }: { payment: FeePayment; users: SchoolUser[] }) {
  const name = users.find((user) => user.id === payment.recordedByUserId)?.name ?? 'School finance team'
  return <article className="payment-history-row">
    <div><strong>{formatDate(payment.date)}</strong><span>{formatCurrency(payment.amount)}</span></div>
    <div><span>{payment.method}</span><small>{payment.reference || 'No reference'} · {name}</small></div>
  </article>
}

function FeeMetric({ label, value, icon: Icon, tone }: { label: string; value: string; icon: LucideIcon; tone: string }) {
  return <article className={`fees-metric-card ${tone}`}><div><span>{label}</span><Icon size={18} /></div><strong>{value}</strong></article>
}

function FeesLoadingState() {
  return <section className="fees-page fees-loading" aria-label="Loading fee information"><div className="skeleton fees-title-skeleton" /><div className="fees-summary-grid">{Array.from({ length: 4 }).map((_, index) => <div className="skeleton fees-card-skeleton" key={index} />)}</div><div className="skeleton fees-content-skeleton" /></section>
}

function FeesErrorState({ error, onRetry }: { error: string; onRetry: () => void }) {
  return <section className="fees-state-card"><div className="fees-empty-icon"><AlertTriangle size={20} /></div><h1>We couldn't load fee information.</h1><p>{error}</p><button type="button" className="primary-button small-button" onClick={onRetry}>Try Again</button></section>
}

function formatCurrency(amount: number): string {
  return `PKR ${new Intl.NumberFormat('en-PK', { maximumFractionDigits: 2 }).format(amount)}`
}

function formatDate(date: string): string {
  if (!date) return '—'
  return new Intl.DateTimeFormat('en', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`))
}

function formatMonth(month: string): string {
  const date = new Date(`${month}-01T00:00:00Z`)
  return Number.isNaN(date.getTime())
    ? month
    : new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date)
}

function statusClass(status: FeeInvoiceView['status']): string {
  return status.toLowerCase().replace(' ', '-')
}

function attentionLevel(invoice: FeeInvoiceView): 'HIGH' | 'MEDIUM' | 'NOTICE' {
  return invoice.overdueDays > 60 ? 'HIGH' : invoice.overdueDays > 30 ? 'MEDIUM' : 'NOTICE'
}

function CreateInvoiceModal({
  isOpen,
  onClose,
  students,
  timeZone,
  defaultStudentId,
  onCreate,
}: {
  isOpen: boolean
  onClose: () => void
  students: Student[]
  timeZone?: string | null
  defaultStudentId?: string
  onCreate: (submission: FeeInvoiceCreationInput) => Promise<boolean>
}) {
  const [studentId, setStudentId] = useState(defaultStudentId ?? '')
  const [feePeriod, setFeePeriod] = useState(() => schoolMonthKey(timeZone))
  const [dueDate, setDueDate] = useState(() => schoolDateAfterDays(timeZone, 14))
  const [lineItems, setLineItems] = useState<Array<{ id: string; label: string; amount: string }>>([
    { id: '1', label: 'Monthly Tuition Fee', amount: '' },
  ])
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  if (!isOpen) return null

  const activeStudents = students.filter((student) => student.status === 'Active' && !(student as any).deleted_at && !(student as any).deletedAt)

  const totalAmount = lineItems.reduce((sum, item) => {
    const val = parseFloat(item.amount)
    return sum + (Number.isFinite(val) && val > 0 ? val : 0)
  }, 0)

  const handleAddLineItem = () => {
    setLineItems((current) => [
      ...current,
      { id: String(Date.now() + Math.random()), label: '', amount: '' },
    ])
  }

  const handleRemoveLineItem = (id: string) => {
    if (lineItems.length <= 1) return
    setLineItems((current) => current.filter((item) => item.id !== id))
  }

  const handleUpdateLineItem = (id: string, field: 'label' | 'amount', value: string) => {
    setLineItems((current) =>
      current.map((item) => (item.id === id ? { ...item, [field]: value } : item)),
    )
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submitting) return
    setError('')
    setSuccess('')

    if (!studentId) {
      setError('Please select an active student.')
      return
    }
    if (!feePeriod) {
      setError('Please select a fee period.')
      return
    }
    if (!dueDate) {
      setError('Please enter a due date.')
      return
    }
    const normalizedPeriod = feePeriod.length === 7 ? `${feePeriod}-01` : feePeriod
    if (dueDate < normalizedPeriod) {
      setError('Invoice due date cannot be earlier than the fee period month.')
      return
    }
    if (lineItems.length === 0) {
      setError('Please add at least one line item.')
      return
    }
    for (const item of lineItems) {
      if (!item.label.trim()) {
        setError('Every line item must have a non-empty description.')
        return
      }
      const val = parseFloat(item.amount)
      if (!Number.isFinite(val) || val <= 0) {
        setError(`Amount for "${item.label.trim()}" must be greater than zero.`)
        return
      }
    }
    if (totalAmount <= 0) {
      setError('Total invoice amount must be greater than zero.')
      return
    }

    setSubmitting(true)
    try {
      const saved = await onCreate({
        studentId,
        feePeriod: normalizedPeriod,
        dueDate,
        lineItems: lineItems.map((item) => ({
          label: item.label.trim(),
          amount: parseFloat(item.amount),
        })),
      })
      if (saved) {
        setSuccess('Fee invoice created successfully.')
        setTimeout(() => {
          onClose()
        }, 800)
      } else {
        setError('Invoice could not be created. Please review the details.')
      }
    } catch (createErr) {
      setError(createErr instanceof Error ? createErr.message : 'Invoice could not be created. Please review the details.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="user-modal-backdrop" onClick={onClose} role="presentation">
      <div
        className="user-modal invoice-create-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-labelledby="create-invoice-title"
      >
        <div className="user-modal-heading">
          <div>
            <h2 id="create-invoice-title">Create Fee Invoice</h2>
            <p className="student-muted" style={{ margin: '4px 0 0', fontSize: '0.85rem' }}>
              Issue a new monthly fee invoice with verified line items.
            </p>
          </div>
          <button type="button" className="text-button" onClick={onClose} disabled={submitting}>
            <X size={18} />
          </button>
        </div>

        <form className="invoice-create-form" onSubmit={handleSubmit}>
          <div className="invoice-form-grid">
            <label>
              Student *
              <select
                required
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                disabled={submitting || Boolean(defaultStudentId)}
              >
                <option value="">Select an active student</option>
                {activeStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.firstName} {s.lastName} · {s.studentId} ({s.className}-{s.section})
                  </option>
                ))}
              </select>
            </label>

            <label>
              Fee Month / Period *
              <input
                type="month"
                required
                value={feePeriod}
                onChange={(e) => setFeePeriod(e.target.value)}
                disabled={submitting}
              />
            </label>

            <label>
              Due Date *
              <input
                type="date"
                required
                value={dueDate}
                min={feePeriod ? `${feePeriod}-01` : undefined}
                onChange={(e) => setDueDate(e.target.value)}
                disabled={submitting}
              />
            </label>
          </div>

          <div className="invoice-line-items-section">
            <div className="invoice-line-items-heading">
              <h3>Line Items</h3>
              <button
                type="button"
                className="secondary-button small-button"
                onClick={handleAddLineItem}
                disabled={submitting}
              >
                <Plus size={14} /> Add Line Item
              </button>
            </div>

            <div className="invoice-line-items-list">
              {lineItems.map((item, index) => (
                <div key={item.id} className="invoice-line-item-row">
                  <div className="invoice-item-label-col">
                    <label className="visually-hidden">Line item description {index + 1}</label>
                    <input
                      type="text"
                      placeholder="e.g. Tuition Fee, Exam Fee, Transport"
                      required
                      value={item.label}
                      onChange={(e) => handleUpdateLineItem(item.id, 'label', e.target.value)}
                      disabled={submitting}
                    />
                  </div>
                  <div className="invoice-item-amount-col">
                    <label className="visually-hidden">Line item amount {index + 1}</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      placeholder="Amount (PKR)"
                      required
                      value={item.amount}
                      onChange={(e) => handleUpdateLineItem(item.id, 'amount', e.target.value)}
                      disabled={submitting}
                    />
                  </div>
                  <button
                    type="button"
                    className="invoice-item-remove-button"
                    title="Remove line item"
                    disabled={lineItems.length <= 1 || submitting}
                    onClick={() => handleRemoveLineItem(item.id)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>

            <div className="invoice-live-total-card">
              <span>Calculated Total</span>
              <strong>PKR {new Intl.NumberFormat('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(totalAmount)}</strong>
            </div>
          </div>

          {error ? <p className="fee-form-error" role="alert">{error}</p> : null}
          {success ? <p className="fee-form-success" role="status">{success}</p> : null}

          <div className="user-modal-actions">
            <button type="button" className="secondary-button" onClick={onClose} disabled={submitting}>
              Cancel
            </button>
            <button type="submit" className="primary-button" disabled={submitting || totalAmount <= 0}>
              {submitting ? 'Creating Invoice…' : 'Create Invoice'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function validateBulkInvoiceItems(
  lineItems: Array<{ id: string; label: string; amount: string }>,
  totalAmount: number,
): string | null {
  if (lineItems.length === 0) return 'Please add at least one line item.'
  for (const item of lineItems) {
    if (!item.label.trim()) return 'Every line item must have a non-empty description.'
    const val = Number.parseFloat(item.amount)
    if (!Number.isFinite(val) || val <= 0) {
      return `Amount for "${item.label.trim()}" must be greater than zero.`
    }
  }
  if (totalAmount <= 0) return 'Total invoice amount must be greater than zero.'
  return null
}

function BulkCreateInvoiceModal({
  isOpen,
  onClose,
  students,
  existingInvoices,
  timeZone,
  onCompleted,
}: Readonly<{
  isOpen: boolean
  onClose: () => void
  students: Student[]
  existingInvoices: FeeInvoiceView[]
  timeZone?: string | null
  onCompleted: () => Promise<unknown> | void
}>) {
  const activeStudents = useMemo(
    () => students.filter((student) => student.status === 'Active'),
    [students],
  )
  const classOptions = useMemo(
    () => [...new Set(activeStudents.map((student) => student.className))].sort(compareClassNames),
    [activeStudents],
  )
  const [selectedClass, setSelectedClass] = useState(() => classOptions[0] ?? '')
  const [selectedSection, setSelectedSection] = useState('')
  const [feePeriod, setFeePeriod] = useState(() => schoolMonthKey(timeZone))
  const [dueDate, setDueDate] = useState(() => schoolDateAfterDays(timeZone, 14))
  const [lineItems, setLineItems] = useState<Array<{ id: string; label: string; amount: string }>>([
    { id: '1', label: 'Monthly Tuition Fee', amount: '' },
  ])
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const sectionOptions = useMemo(
    () => [...new Set(
      activeStudents
        .filter((student) => !selectedClass || student.className === selectedClass)
        .map((student) => student.section),
    )].sort(compareNaturalText),
    [activeStudents, selectedClass],
  )

  const targetStudents = useMemo(
    () => activeStudents.filter((student) =>
      Boolean(selectedClass) &&
      student.className === selectedClass &&
      (!selectedSection || student.section === selectedSection),
    ),
    [activeStudents, selectedClass, selectedSection],
  )

  const alreadyInvoicedIds = useMemo(() => {
    const monthKey = feePeriod.slice(0, 7)
    return new Set(
      existingInvoices
        .filter((inv) => inv.month === monthKey && !inv.voidedAt)
        .map((inv) => inv.studentId),
    )
  }, [existingInvoices, feePeriod])

  const studentsToInvoice = useMemo(
    () => targetStudents.filter((student) => !alreadyInvoicedIds.has(student.id)),
    [targetStudents, alreadyInvoicedIds],
  )

  if (!isOpen) return null

  const skippedCount = targetStudents.length - studentsToInvoice.length
  const totalAmount = lineItems.reduce((sum, item) => {
    const val = Number.parseFloat(item.amount)
    return sum + (Number.isFinite(val) && val > 0 ? val : 0)
  }, 0)

  const handleAddLineItem = () => {
    setLineItems((current) => [
      ...current,
      { id: String(Date.now() + Math.random()), label: '', amount: '' },
    ])
  }

  const handleRemoveLineItem = (id: string) => {
    if (lineItems.length <= 1) return
    setLineItems((current) => current.filter((item) => item.id !== id))
  }

  const handleUpdateLineItem = (id: string, field: 'label' | 'amount', value: string) => {
    setLineItems((current) =>
      current.map((item) => (item.id === id ? { ...item, [field]: value } : item)),
    )
  }

  const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submitting) return
    setError('')
    setSuccess('')

    if (!selectedClass) {
      setError('Please select a class.')
      return
    }
    if (!feePeriod) {
      setError('Please select a fee period.')
      return
    }
    if (!dueDate) {
      setError('Please enter a due date.')
      return
    }
    const normalizedPeriod = feePeriod.length === 7 ? `${feePeriod}-01` : feePeriod
    if (dueDate < normalizedPeriod) {
      setError('Invoice due date cannot be earlier than the fee period month.')
      return
    }
    const itemsError = validateBulkInvoiceItems(lineItems, totalAmount)
    if (itemsError) {
      setError(itemsError)
      return
    }
    if (studentsToInvoice.length === 0) {
      setError('All active students in the selected class already have an invoice for this fee period.')
      return
    }

    setSubmitting(true)
    try {
      const result = await createBulkFeeInvoices(
        studentsToInvoice.map((student) => student.id),
        {
          feePeriod: normalizedPeriod,
          dueDate,
          lineItems: lineItems.map((item) => ({
            label: item.label.trim(),
            amount: Number.parseFloat(item.amount),
          })),
        },
      )
      await onCompleted()
      if (result.createdCount > 0 && result.failedCount === 0) {
        setSuccess(`Created ${result.createdCount} invoice(s) for Class ${selectedClass}${selectedSection ? `-${selectedSection}` : ''}.`)
        setTimeout(() => onClose(), 900)
      } else if (result.createdCount > 0) {
        setSuccess(`Created ${result.createdCount} invoice(s); ${result.failedCount} failed${result.firstError ? `: ${result.firstError}` : '.'}`)
      } else {
        setError(result.firstError ?? 'Invoices could not be created. Please review the details.')
      }
    } catch (bulkErr) {
      setError(bulkErr instanceof Error ? bulkErr.message : 'Bulk invoice creation failed.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="user-modal-backdrop" onClick={onClose} role="presentation">
      <div
        className="user-modal invoice-create-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-labelledby="bulk-create-invoice-title"
      >
        <div className="user-modal-heading">
          <div>
            <h2 id="bulk-create-invoice-title">Bulk Create Invoices by Class</h2>
            <p className="student-muted" style={{ margin: '4px 0 0', fontSize: '0.85rem' }}>
              Issue monthly fee invoices for all active students in a class or section.
            </p>
          </div>
          <button type="button" className="text-button" onClick={onClose} disabled={submitting}>
            <X size={18} />
          </button>
        </div>

        <form className="invoice-create-form" onSubmit={(e) => void handleSubmit(e)}>
          <div className="invoice-form-grid invoice-form-grid-2col">
            <label>
              Class *
              <select
                required
                value={selectedClass}
                onChange={(e) => { setSelectedClass(e.target.value); setSelectedSection('') }}
                disabled={submitting || classOptions.length === 0}
              >
                <option value="">Select class</option>
                {classOptions.map((cls) => (
                  <option key={cls} value={cls}>Class {cls}</option>
                ))}
              </select>
            </label>

            <label>
              Section
              <select
                value={selectedSection}
                onChange={(e) => setSelectedSection(e.target.value)}
                disabled={submitting || !selectedClass}
              >
                <option value="">All sections</option>
                {sectionOptions.map((sec) => (
                  <option key={sec} value={sec}>Section {sec}</option>
                ))}
              </select>
            </label>

            <label>
              Fee Month / Period *
              <input
                type="month"
                required
                value={feePeriod}
                onChange={(e) => setFeePeriod(e.target.value)}
                disabled={submitting}
              />
            </label>

            <label>
              Due Date *
              <input
                type="date"
                required
                value={dueDate}
                min={feePeriod ? `${feePeriod}-01` : undefined}
                onChange={(e) => setDueDate(e.target.value)}
                disabled={submitting}
              />
            </label>
          </div>

          {selectedClass ? (
            <div className="invoice-bulk-summary">
              <strong>{studentsToInvoice.length}</strong> of {targetStudents.length} active student(s) in Class {selectedClass}{selectedSection ? `-${selectedSection}` : ''} will be invoiced
              {skippedCount > 0 ? ` (${skippedCount} already invoiced for ${formatMonth(feePeriod.slice(0, 7))} will be skipped)` : ''}.
            </div>
          ) : null}

          <div className="invoice-line-items-section">
            <div className="invoice-line-items-heading">
              <h3>Line Items (per student)</h3>
              <button
                type="button"
                className="secondary-button small-button"
                onClick={handleAddLineItem}
                disabled={submitting}
              >
                <Plus size={14} /> Add Line Item
              </button>
            </div>

            <div className="invoice-line-items-list">
              {lineItems.map((item) => (
                <div className="invoice-line-item-row" key={item.id}>
                  <div className="invoice-item-label-col">
                    <input
                      type="text"
                      required
                      placeholder="Fee description (e.g. Tuition Fee)"
                      value={item.label}
                      onChange={(e) => handleUpdateLineItem(item.id, 'label', e.target.value)}
                      disabled={submitting}
                    />
                  </div>
                  <div className="invoice-item-amount-col">
                    <input
                      type="number"
                      required
                      min="1"
                      step="0.01"
                      placeholder="Amount (PKR)"
                      value={item.amount}
                      onChange={(e) => handleUpdateLineItem(item.id, 'amount', e.target.value)}
                      disabled={submitting}
                    />
                  </div>
                  <button
                    type="button"
                    className="invoice-item-remove-button"
                    title="Remove line item"
                    disabled={lineItems.length <= 1 || submitting}
                    onClick={() => handleRemoveLineItem(item.id)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>

            <div className="invoice-live-total-card">
              <span>Per-student Total ({studentsToInvoice.length} students)</span>
              <strong>PKR {new Intl.NumberFormat('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(totalAmount)}</strong>
            </div>
          </div>

          {error ? <p className="fee-form-error" role="alert">{error}</p> : null}
          {success ? <output className="fee-form-success">{success}</output> : null}

          <div className="user-modal-actions">
            <button type="button" className="secondary-button" onClick={onClose} disabled={submitting}>
              Cancel
            </button>
            <button type="submit" className="primary-button" disabled={submitting || totalAmount <= 0 || studentsToInvoice.length === 0}>
              {submitting ? `Creating ${studentsToInvoice.length} Invoices…` : `Create ${studentsToInvoice.length} Invoices`}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
