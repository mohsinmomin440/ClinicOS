import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Receipt, Plus, CreditCard, FileDown, RotateCcw, ShieldCheck } from 'lucide-react';
import { api } from '@/services/api';
import { formatINR, getApiErrorMessage } from '@/utils/cn';
import { useAuthStore } from '@/store/useAuthStore';
import { useUiStore } from '@/store/useUiStore';
import { PERMISSIONS, CHARGE_CATEGORIES, PAYMENT_METHODS } from '@clinicos/shared';
import {
  ClayCard,
  ClayButton,
  ClayInput,
  ClaySelect,
  ClayBadge,
  ClayTabs,
  ClayModal,
  ClayTableContainer,
  statusTone,
} from '@/components/clay';
import { PageHeader, SkeletonTable, EmptyState } from '@/components/ui/States';

export function BillingAndInsurance() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuthStore();
  const { addToast } = useUiStore();
  const [tab, setTab] = useState('invoices');

  const [invModalOpen, setInvModalOpen] = useState(false);
  const [newInv, setNewInv] = useState({
    patientId: '',
    category: 'CONSULTATION',
    description: 'Outpatient Specialist Consultation',
    quantity: 1,
    unitPrice: 750,
    discountAmount: 0,
    taxRate: 0,
  });

  const [payModalInv, setPayModalInv] = useState(null);
  const [payForm, setPayForm] = useState({ amount: '', method: 'UPI', transactionRef: '' });

  const [refundModalInv, setRefundModalInv] = useState(null);
  const [refundForm, setRefundForm] = useState({ paymentId: '', amount: '', reason: '' });

  const [claimModalOpen, setClaimModalOpen] = useState(false);
  const [claimForm, setClaimForm] = useState({ policyId: '', invoiceId: '', claimedAmount: '' });
  const [providerOpen, setProviderOpen] = useState(false);
  const [newProvider, setNewProvider] = useState({ code: '', name: '', contactPerson: '', phone: '', email: '' });
  const [policyOpen, setPolicyOpen] = useState(false);
  const [newPolicy, setNewPolicy] = useState({
    patientId: '',
    providerId: '',
    policyNumber: '',
    coverageLimit: 500000,
    coPayPercent: 10,
    validFrom: new Date().toISOString().slice(0, 10),
    validTo: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
  });

  const { data: invoices = [], isLoading } = useQuery({
    queryKey: ['billing', 'invoices'],
    queryFn: async () => (await api.get('/billing/invoices?limit=50')).data.data,
  });

  const { data: claims = [] } = useQuery({
    queryKey: ['insurance', 'claims'],
    enabled: hasPermission(PERMISSIONS.INSURANCE_READ),
    queryFn: async () => (await api.get('/insurance/claims')).data.data,
  });

  const { data: policies = [] } = useQuery({
    queryKey: ['insurance', 'policies'],
    enabled: hasPermission(PERMISSIONS.INSURANCE_READ),
    queryFn: async () => (await api.get('/insurance/policies')).data.data,
  });

  const { data: providers = [] } = useQuery({
    queryKey: ['insurance', 'providers'],
    enabled: hasPermission(PERMISSIONS.INSURANCE_READ),
    queryFn: async () => (await api.get('/insurance/providers')).data.data,
  });

  const { data: patients = [] } = useQuery({
    queryKey: ['patients-select'],
    queryFn: async () => (await api.get('/patients?limit=100')).data.data,
  });

  const createInvMut = useMutation({
    mutationFn: () =>
      api.post('/billing/invoices', {
        patientId: newInv.patientId,
        discountAmount: Number(newInv.discountAmount || 0),
        items: [
          {
            category: newInv.category,
            description: newInv.description,
            quantity: Number(newInv.quantity),
            unitPrice: Number(newInv.unitPrice),
            taxRate: Number(newInv.taxRate || 0),
          },
        ],
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['billing'] });
      setInvModalOpen(false);
      addToast({ title: 'Invoice Generated', message: `${res.data.data.invoiceNumber} created.` });
    },
    onError: (err) => addToast({ title: 'Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const payMut = useMutation({
    mutationFn: () =>
      api.post(`/billing/invoices/${payModalInv.id}/payments`, {
        amount: Number(payForm.amount),
        method: payForm.method,
        transactionRef: payForm.transactionRef || undefined,
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['billing'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setPayModalInv(null);
      addToast({
        title: 'Payment Recorded',
        message: `Receipt ${res.data.data.payment.receiptNumber} • Status: ${res.data.data.invoice.paymentStatus}`,
      });
    },
    onError: (err) => addToast({ title: 'Payment Rejected', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const refundMut = useMutation({
    mutationFn: () =>
      api.post(`/billing/invoices/${refundModalInv.id}/refunds`, {
        paymentId: refundForm.paymentId,
        amount: Number(refundForm.amount),
        reason: refundForm.reason,
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['billing'] });
      setRefundModalInv(null);
      addToast({ title: 'Refund Processed', message: `Credit Note ${res.data.data.refund.creditNoteNumber} issued.` });
    },
    onError: (err) => addToast({ title: 'Refund Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const createClaimMut = useMutation({
    mutationFn: () =>
      api.post('/insurance/claims', {
        policyId: claimForm.policyId,
        invoiceId: claimForm.invoiceId,
        claimedAmount: Number(claimForm.claimedAmount),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['insurance'] });
      setClaimModalOpen(false);
      addToast({ title: 'Insurance Claim Created' });
    },
    onError: (err) => addToast({ title: 'Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const updateClaimStatusMut = useMutation({
    mutationFn: ({ id, status, approvedAmount }) =>
      api.patch(`/insurance/claims/${id}/status`, { status, approvedAmount }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['insurance'] });
      addToast({ title: 'Claim Status Updated' });
    },
  });

  const createProviderMut = useMutation({
    mutationFn: () => api.post('/insurance/providers', newProvider),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['insurance', 'providers'] });
      setProviderOpen(false);
      setNewProvider({ code: '', name: '', contactPerson: '', phone: '', email: '' });
      addToast({ title: 'Insurance Provider Added' });
    },
    onError: (err) => addToast({ title: 'Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const createPolicyMut = useMutation({
    mutationFn: () => api.post('/insurance/policies', newPolicy),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['insurance', 'policies'] });
      setPolicyOpen(false);
      addToast({ title: 'Patient Insurance Policy Added' });
    },
    onError: (err) => addToast({ title: 'Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const downloadInvoicePdf = async (inv) => {
    try {
      const res = await api.get(`/billing/invoices/${inv.id}/pdf`, { responseType: 'blob' });
      window.open(URL.createObjectURL(res.data), '_blank');
    } catch (err) {
      addToast({ title: 'PDF Error', message: getApiErrorMessage(err), type: 'warning' });
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Billing, Payments & Insurance"
        subtitle="Decimal-safe invoicing, partial payments, Razorpay readiness, refunds & claims"
        actions={
          <div className="flex flex-wrap gap-2">
            {hasPermission(PERMISSIONS.BILLING_CREATE) && (
              <ClayButton
                onClick={() => {
                  setNewInv((s) => ({ ...s, patientId: patients[0]?.id || '' }));
                  setInvModalOpen(true);
                }}
              >
                <Plus className="w-4 h-4" /> Create Invoice
              </ClayButton>
            )}
            {hasPermission(PERMISSIONS.INSURANCE_MANAGE) && policies.length > 0 && invoices.length > 0 && (
              <ClayButton
                variant="secondary"
                onClick={() => {
                  setClaimForm({
                    policyId: policies[0].id,
                    invoiceId: invoices[0].id,
                    claimedAmount: Number(invoices[0].totalAmount),
                  });
                  setClaimModalOpen(true);
                }}
              >
                <ShieldCheck className="w-4 h-4" /> New Insurance Claim
              </ClayButton>
            )}
          </div>
        }
      />

      <ClayTabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { value: 'invoices', label: `Invoices (${invoices.length})` },
          { value: 'claims', label: `Insurance Claims (${claims.length})` },
          { value: 'policies', label: `Patient Policies (${policies.length})` },
        ]}
      />

      {tab === 'invoices' &&
        (isLoading ? (
          <SkeletonTable rows={5} />
        ) : (
          <ClayTableContainer
            columns={[
              { key: 'invoiceNumber', header: 'Invoice #', render: (r) => <span className="font-bold text-xs">{r.invoiceNumber}</span> },
              {
                key: 'patient',
                header: 'Patient',
                render: (r) => (
                  <div>
                    <p className="font-bold text-clay-navy">{r.patient.firstName} {r.patient.lastName}</p>
                    <p className="text-xs text-clay-muted">{r.patient.uhid}</p>
                  </div>
                ),
              },
              { key: 'totalAmount', header: 'Total', render: (r) => <span className="font-bold">{formatINR(r.totalAmount)}</span> },
              { key: 'paidAmount', header: 'Paid', render: (r) => <span className="text-emerald-600 font-semibold">{formatINR(r.paidAmount)}</span> },
              { key: 'balanceDue', header: 'Balance', render: (r) => <span className="text-rose-600 font-bold">{formatINR(r.balanceDue)}</span> },
              { key: 'paymentStatus', header: 'Status', render: (r) => <ClayBadge tone={statusTone(r.paymentStatus)}>{r.paymentStatus}</ClayBadge> },
              {
                key: 'actions',
                header: 'Actions',
                render: (r) => (
                  <div className="flex flex-wrap gap-1.5">
                    {Number(r.balanceDue) > 0 && hasPermission(PERMISSIONS.BILLING_PAYMENT_RECORD) && (
                      <ClayButton
                        size="sm"
                        onClick={() => {
                          setPayForm({ amount: String(r.balanceDue), method: 'UPI', transactionRef: '' });
                          setPayModalInv(r);
                        }}
                      >
                        <CreditCard className="w-3.5 h-3.5" /> Pay
                      </ClayButton>
                    )}
                    {r.payments?.length > 0 && hasPermission(PERMISSIONS.BILLING_REFUND) && (
                      <ClayButton
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setRefundForm({ paymentId: r.payments[0].id, amount: String(r.payments[0].amount), reason: '' });
                          setRefundModalInv(r);
                        }}
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Refund
                      </ClayButton>
                    )}
                    <ClayButton size="sm" variant="secondary" onClick={() => downloadInvoicePdf(r)}>
                      <FileDown className="w-3.5 h-3.5" /> PDF
                    </ClayButton>
                  </div>
                ),
              },
            ]}
            rows={invoices}
            emptyState={<EmptyState icon={Receipt} title="No invoices found" />}
            renderMobileCard={(r) => (
              <div className="space-y-2">
                <div className="flex justify-between items-start">
                  <div>
                    <p className="font-bold text-clay-navy">{r.invoiceNumber} — {r.patient.firstName} {r.patient.lastName}</p>
                    <p className="text-xs text-clay-muted">Total: {formatINR(r.totalAmount)} • Due: {formatINR(r.balanceDue)}</p>
                  </div>
                  <ClayBadge tone={statusTone(r.paymentStatus)}>{r.paymentStatus}</ClayBadge>
                </div>
                <div className="flex flex-wrap gap-2">
                  {Number(r.balanceDue) > 0 && hasPermission(PERMISSIONS.BILLING_PAYMENT_RECORD) && (
                    <ClayButton
                      size="sm"
                      onClick={() => {
                        setPayForm({ amount: String(r.balanceDue), method: 'UPI', transactionRef: '' });
                        setPayModalInv(r);
                      }}
                    >
                      Record Payment
                    </ClayButton>
                  )}
                  <ClayButton size="sm" variant="secondary" onClick={() => downloadInvoicePdf(r)}>PDF</ClayButton>
                </div>
              </div>
            )}
          />
        ))}

      {tab === 'claims' && (
        <div className="space-y-3">
          {!claims.length ? (
            <ClayCard><EmptyState icon={ShieldCheck} title="No insurance claims filed yet" /></ClayCard>
          ) : (
            claims.map((c) => (
              <ClayCard key={c.id} className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-extrabold text-clay-navy">{c.claimNumber}</span>
                    <ClayBadge tone={statusTone(c.status)}>{c.status}</ClayBadge>
                  </div>
                  <p className="text-xs text-clay-muted mt-0.5">
                    {c.patient.firstName} {c.patient.lastName} • {c.policy.provider.name} ({c.policy.policyNumber}) • Claimed: {formatINR(c.claimedAmount)} • Patient Share: {formatINR(c.patientResponsibility)}
                  </p>
                </div>
                <div className="flex gap-2">
                  {c.status === 'DRAFT' && (
                    <ClayButton size="sm" onClick={() => updateClaimStatusMut.mutate({ id: c.id, status: 'SUBMITTED' })}>
                      Submit Claim
                    </ClayButton>
                  )}
                  {c.status === 'SUBMITTED' && (
                    <ClayButton
                      size="sm"
                      variant="softTeal"
                      onClick={() =>
                        updateClaimStatusMut.mutate({
                          id: c.id,
                          status: 'APPROVED',
                          approvedAmount: Number(c.claimedAmount),
                        })
                      }
                    >
                      Mark Approved
                    </ClayButton>
                  )}
                </div>
              </ClayCard>
            ))
          )}
        </div>
      )}

      {tab === 'policies' && (
        <div className="space-y-4">
          {hasPermission(PERMISSIONS.INSURANCE_MANAGE) && (
            <div className="flex flex-wrap justify-end gap-2">
              <ClayButton variant="secondary" onClick={() => setProviderOpen(true)}>
                <Plus className="w-4 h-4" /> Add Provider
              </ClayButton>
              {providers.length > 0 && patients.length > 0 && (
                <ClayButton
                  onClick={() => {
                    setNewPolicy((p) => ({
                      ...p,
                      patientId: patients[0]?.id || '',
                      providerId: providers[0]?.id || '',
                    }));
                    setPolicyOpen(true);
                  }}
                >
                  <Plus className="w-4 h-4" /> Add Patient Policy
                </ClayButton>
              )}
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {policies.map((p) => (
              <ClayCard key={p.id} className="space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <span className="font-bold text-clay-navy">{p.provider.name}</span>
                  <ClayBadge tone="teal">{p.policyNumber}</ClayBadge>
                </div>
                <p className="text-xs text-clay-muted">
                  Patient: {p.patient.firstName} {p.patient.lastName} ({p.patient.uhid})
                </p>
                <p className="text-xs">
                  Coverage Limit: <strong>{formatINR(p.coverageLimit)}</strong> • Co-Pay: {Number(p.coPayPercent)}%
                </p>
              </ClayCard>
            ))}
          </div>
        </div>
      )}

      {/* Create Invoice Modal */}
      <ClayModal open={invModalOpen} onClose={() => setInvModalOpen(false)} title="Create Patient Invoice">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createInvMut.mutate();
          }}
          className="grid grid-cols-1 sm:grid-cols-2 gap-3"
        >
          <ClaySelect
            label="Patient *"
            value={newInv.patientId}
            onChange={(e) => setNewInv({ ...newInv, patientId: e.target.value })}
            options={patients.map((p) => ({ value: p.id, label: `${p.firstName} ${p.lastName} (${p.uhid})` }))}
          />
          <ClaySelect
            label="Category"
            value={newInv.category}
            onChange={(e) => setNewInv({ ...newInv, category: e.target.value })}
            options={CHARGE_CATEGORIES.map((c) => ({ value: c, label: c }))}
          />
          <ClayInput
            label="Service Description *"
            required
            containerClassName="sm:col-span-2"
            value={newInv.description}
            onChange={(e) => setNewInv({ ...newInv, description: e.target.value })}
          />
          <ClayInput label="Quantity" type="number" min="1" value={newInv.quantity} onChange={(e) => setNewInv({ ...newInv, quantity: e.target.value })} />
          <ClayInput label="Unit Price (INR)" type="number" step="0.01" value={newInv.unitPrice} onChange={(e) => setNewInv({ ...newInv, unitPrice: e.target.value })} />
          <ClayInput label="Invoice Discount (INR)" type="number" step="0.01" value={newInv.discountAmount} onChange={(e) => setNewInv({ ...newInv, discountAmount: e.target.value })} />
          <ClayInput label="Tax / GST (%)" type="number" step="0.01" value={newInv.taxRate} onChange={(e) => setNewInv({ ...newInv, taxRate: e.target.value })} />
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <ClayButton variant="secondary" onClick={() => setInvModalOpen(false)}>Cancel</ClayButton>
            <ClayButton type="submit" loading={createInvMut.isPending}>Generate Invoice</ClayButton>
          </div>
        </form>
      </ClayModal>

      {/* Record Payment Modal */}
      <ClayModal open={Boolean(payModalInv)} onClose={() => setPayModalInv(null)} title={`Record Payment — ${payModalInv?.invoiceNumber || ''}`}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            payMut.mutate();
          }}
          className="space-y-3.5"
        >
          <p className="text-xs text-clay-muted">
            Outstanding Balance: <strong className="text-clay-navy">{formatINR(payModalInv?.balanceDue)}</strong>
          </p>
          <ClayInput label="Amount (INR) *" type="number" step="0.01" required value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} />
          <ClaySelect
            label="Payment Method"
            value={payForm.method}
            onChange={(e) => setPayForm({ ...payForm, method: e.target.value })}
            options={PAYMENT_METHODS.map((m) => ({ value: m, label: m }))}
          />
          <ClayInput label="Transaction Reference / UPI ID" value={payForm.transactionRef} onChange={(e) => setPayForm({ ...payForm, transactionRef: e.target.value })} />
          <div className="flex justify-end gap-2">
            <ClayButton variant="secondary" onClick={() => setPayModalInv(null)}>Cancel</ClayButton>
            <ClayButton type="submit" loading={payMut.isPending}>Record Verified Payment</ClayButton>
          </div>
        </form>
      </ClayModal>

      {/* Refund Modal */}
      <ClayModal open={Boolean(refundModalInv)} onClose={() => setRefundModalInv(null)} title={`Process Refund — ${refundModalInv?.invoiceNumber || ''}`}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            refundMut.mutate();
          }}
          className="space-y-3.5"
        >
          <ClayInput label="Refund Amount (INR) *" type="number" step="0.01" required value={refundForm.amount} onChange={(e) => setRefundForm({ ...refundForm, amount: e.target.value })} />
          <ClayInput label="Refund Reason *" required value={refundForm.reason} onChange={(e) => setRefundForm({ ...refundForm, reason: e.target.value })} />
          <div className="flex justify-end gap-2">
            <ClayButton variant="secondary" onClick={() => setRefundModalInv(null)}>Cancel</ClayButton>
            <ClayButton type="submit" variant="danger" loading={refundMut.isPending}>Issue Credit Note</ClayButton>
          </div>
        </form>
      </ClayModal>

      {/* Insurance Claim Modal */}
      <ClayModal open={claimModalOpen} onClose={() => setClaimModalOpen(false)} title="Create Insurance Claim">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createClaimMut.mutate();
          }}
          className="space-y-3.5"
        >
          <ClaySelect
            label="Patient Policy"
            value={claimForm.policyId}
            onChange={(e) => setClaimForm({ ...claimForm, policyId: e.target.value })}
            options={policies.map((p) => ({ value: p.id, label: `${p.provider.name} (${p.policyNumber})` }))}
          />
          <ClaySelect
            label="Invoice"
            value={claimForm.invoiceId}
            onChange={(e) => setClaimForm({ ...claimForm, invoiceId: e.target.value })}
            options={invoices.map((i) => ({ value: i.id, label: `${i.invoiceNumber} (${formatINR(i.totalAmount)})` }))}
          />
          <ClayInput label="Claimed Amount (INR)" type="number" required value={claimForm.claimedAmount} onChange={(e) => setClaimForm({ ...claimForm, claimedAmount: e.target.value })} />
          <div className="flex justify-end gap-2">
            <ClayButton variant="secondary" onClick={() => setClaimModalOpen(false)}>Cancel</ClayButton>
            <ClayButton type="submit" loading={createClaimMut.isPending}>Save Draft Claim</ClayButton>
          </div>
        </form>
      </ClayModal>

      <ClayModal open={providerOpen} onClose={() => setProviderOpen(false)} title="Add Insurance Provider">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createProviderMut.mutate();
          }}
          className="space-y-3"
        >
          <ClayInput label="Code *" required value={newProvider.code} onChange={(e) => setNewProvider({ ...newProvider, code: e.target.value })} />
          <ClayInput label="Provider Name *" required value={newProvider.name} onChange={(e) => setNewProvider({ ...newProvider, name: e.target.value })} />
          <ClayInput label="Contact Person" value={newProvider.contactPerson} onChange={(e) => setNewProvider({ ...newProvider, contactPerson: e.target.value })} />
          <ClayInput label="Phone" value={newProvider.phone} onChange={(e) => setNewProvider({ ...newProvider, phone: e.target.value })} />
          <ClayInput label="Email" type="email" value={newProvider.email} onChange={(e) => setNewProvider({ ...newProvider, email: e.target.value })} />
          <div className="flex justify-end gap-2">
            <ClayButton variant="secondary" onClick={() => setProviderOpen(false)}>Cancel</ClayButton>
            <ClayButton type="submit" loading={createProviderMut.isPending}>Save Provider</ClayButton>
          </div>
        </form>
      </ClayModal>

      <ClayModal open={policyOpen} onClose={() => setPolicyOpen(false)} title="Link Patient Insurance Policy">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createPolicyMut.mutate();
          }}
          className="grid grid-cols-1 sm:grid-cols-2 gap-3"
        >
          <ClaySelect label="Patient *" value={newPolicy.patientId} onChange={(e) => setNewPolicy({ ...newPolicy, patientId: e.target.value })} options={patients.map((p) => ({ value: p.id, label: `${p.firstName} ${p.lastName} (${p.uhid})` }))} />
          <ClaySelect label="Provider *" value={newPolicy.providerId} onChange={(e) => setNewPolicy({ ...newPolicy, providerId: e.target.value })} options={providers.map((pr) => ({ value: pr.id, label: pr.name }))} />
          <ClayInput label="Policy Number *" required value={newPolicy.policyNumber} onChange={(e) => setNewPolicy({ ...newPolicy, policyNumber: e.target.value })} />
          <ClayInput label="Coverage Limit (INR) *" type="number" required value={newPolicy.coverageLimit} onChange={(e) => setNewPolicy({ ...newPolicy, coverageLimit: e.target.value })} />
          <ClayInput label="Co-Pay (%)" type="number" step="0.1" value={newPolicy.coPayPercent} onChange={(e) => setNewPolicy({ ...newPolicy, coPayPercent: e.target.value })} />
          <ClayInput label="Valid From *" type="date" required value={newPolicy.validFrom} onChange={(e) => setNewPolicy({ ...newPolicy, validFrom: e.target.value })} />
          <ClayInput label="Valid To *" type="date" required value={newPolicy.validTo} onChange={(e) => setNewPolicy({ ...newPolicy, validTo: e.target.value })} />
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <ClayButton variant="secondary" onClick={() => setPolicyOpen(false)}>Cancel</ClayButton>
            <ClayButton type="submit" loading={createPolicyMut.isPending}>Save Policy</ClayButton>
          </div>
        </form>
      </ClayModal>
    </div>
  );
}
