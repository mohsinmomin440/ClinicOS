import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Pill, AlertTriangle, PackagePlus, CheckCircle2, Plus } from 'lucide-react';
import { api } from '@/services/api';
import { formatDate, formatINR, getApiErrorMessage } from '@/utils/cn';
import { useAuthStore } from '@/store/useAuthStore';
import { useUiStore } from '@/store/useUiStore';
import { PERMISSIONS } from '@clinicos/shared';
import {
  ClayCard,
  ClayButton,
  ClayInput,
  ClaySelect,
  ClayBadge,
  ClayTabs,
  ClayModal,
  statusTone,
} from '@/components/clay';
import { PageHeader, EmptyState } from '@/components/ui/States';

export function Pharmacy() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuthStore();
  const { addToast } = useUiStore();
  const [tab, setTab] = useState('queue');
  const [medModalOpen, setMedModalOpen] = useState(false);
  const [medForm, setMedForm] = useState({
    code: '',
    genericName: '',
    brandName: '',
    manufacturer: '',
    dosageForm: 'TABLET',
    strength: '',
    category: 'General',
    reorderLevel: 20,
    gstPercent: 12,
  });

  const [dispenseModalRx, setDispenseModalRx] = useState(null);
  const [selectedBatches, setSelectedBatches] = useState({});
  const [dispenseQtys, setDispenseQtys] = useState({});

  const [batchModalMed, setBatchModalMed] = useState(null);
  const [batchForm, setBatchForm] = useState({
    batchNumber: '',
    expiryDate: '',
    purchasePrice: '2.0',
    sellingPrice: '4.5',
    quantityReceived: '100',
  });

  const { data: queue = [] } = useQuery({
    queryKey: ['pharmacy', 'queue'],
    queryFn: async () => (await api.get('/pharmacy/queue')).data.data,
  });

  const { data: medicines = [] } = useQuery({
    queryKey: ['pharmacy', 'medicines'],
    queryFn: async () => (await api.get('/pharmacy/medicines?limit=100')).data.data,
  });

  const { data: alerts } = useQuery({
    queryKey: ['pharmacy', 'alerts'],
    queryFn: async () => (await api.get('/pharmacy/alerts')).data.data,
  });

  const dispenseMut = useMutation({
    mutationFn: () =>
      api.post('/pharmacy/dispense', {
        prescriptionId: dispenseModalRx.id,
        items: dispenseModalRx.items
          .filter((it) => Number(dispenseQtys[it.id] || 0) > 0 && selectedBatches[it.id])
          .map((it) => ({
            prescriptionItemId: it.id,
            batchId: selectedBatches[it.id],
            quantity: Number(dispenseQtys[it.id]),
          })),
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['pharmacy'] });
      queryClient.invalidateQueries({ queryKey: ['prescriptions'] });
      queryClient.invalidateQueries({ queryKey: ['billing'] });
      setDispenseModalRx(null);
      addToast({
        title: 'Medicines Dispensed',
        message: `${res.data.data.dispensing.dispenseNumber} & Invoice ${res.data.data.invoice.invoiceNumber} created.`,
      });
    },
    onError: (err) => addToast({ title: 'Dispense Blocked', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const addBatchMut = useMutation({
    mutationFn: () => api.post(`/pharmacy/medicines/${batchModalMed.id}/batches`, batchForm),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pharmacy'] });
      setBatchModalMed(null);
      addToast({ title: 'Batch Added', message: 'Stock and ledger updated.' });
    },
    onError: (err) => addToast({ title: 'Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const addMedicineMut = useMutation({
    mutationFn: () => api.post('/pharmacy/medicines', medForm),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pharmacy'] });
      setMedModalOpen(false);
      setMedForm({ code: '', genericName: '', brandName: '', manufacturer: '', dosageForm: 'TABLET', strength: '', category: 'General', reorderLevel: 20, gstPercent: 12 });
      addToast({ title: 'Medicine Added to Catalog' });
    },
    onError: (err) => addToast({ title: 'Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Pharmacy & Dispensing"
        subtitle="Prescription fulfillment, batch expiry blocking, atomic stock deduction & billing integration"
        actions={
          hasPermission(PERMISSIONS.PHARMACY_CATALOG_MANAGE) && (
            <ClayButton onClick={() => setMedModalOpen(true)}>
              <Plus className="w-4 h-4" /> Add Medicine
            </ClayButton>
          )
        }
      />

      <ClayTabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { value: 'queue', label: `Dispensing Queue (${queue.length})` },
          { value: 'catalog', label: `Medicines & Batches (${medicines.length})` },
          {
            value: 'alerts',
            label: `Stock & Expiry Alerts (${(alerts?.lowOrOutOfStock?.length || 0) + (alerts?.expiringBatches?.length || 0)})`,
          },
        ]}
      />

      {tab === 'queue' && (
        <div className="space-y-3">
          {!queue.length ? (
            <ClayCard><EmptyState icon={Pill} title="No signed prescriptions waiting for dispensing" /></ClayCard>
          ) : (
            queue.map((rx) => (
              <ClayCard key={rx.id} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-extrabold text-clay-navy">{rx.rxNumber}</span>
                      <ClayBadge tone={statusTone(rx.status)}>{rx.status}</ClayBadge>
                    </div>
                    <p className="text-xs text-clay-muted">
                      Patient: <strong>{rx.patient.firstName} {rx.patient.lastName}</strong> ({rx.patient.uhid}) • Dr. {rx.doctor.user.firstName} {rx.doctor.user.lastName}
                    </p>
                  </div>

                  <ClayButton
                    size="sm"
                    onClick={() => {
                      const batchMap = {};
                      const qtyMap = {};
                      rx.items.forEach((it) => {
                        const validBatches = (it.medicine?.batches || []).filter(
                          (b) => new Date(b.expiryDate) > new Date() && b.quantityAvailable > 0
                        );
                        if (validBatches[0]) batchMap[it.id] = validBatches[0].id;
                        qtyMap[it.id] = Math.max(0, it.quantityPrescribed - it.quantityDispensed);
                      });
                      setSelectedBatches(batchMap);
                      setDispenseQtys(qtyMap);
                      setDispenseModalRx(rx);
                    }}
                  >
                    <CheckCircle2 className="w-4 h-4" /> Dispense Medicines
                  </ClayButton>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {rx.items.map((it) => (
                    <div key={it.id} className="clay-card-sm p-2.5 text-xs flex justify-between">
                      <span className="font-semibold">{it.medicineName}</span>
                      <span>Dispensed {it.quantityDispensed} / {it.quantityPrescribed}</span>
                    </div>
                  ))}
                </div>
              </ClayCard>
            ))
          )}
        </div>
      )}

      {tab === 'catalog' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {medicines.map((m) => (
            <ClayCard key={m.id} className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="font-bold text-clay-navy">{m.brandName} ({m.strength})</h4>
                  <p className="text-xs text-clay-muted">{m.genericName} • {m.dosageForm} • GST {Number(m.gstPercent)}%</p>
                </div>
                <ClayBadge tone={m.totalAvailableStock <= m.reorderLevel ? 'amber' : 'mint'}>
                  Stock: {m.totalAvailableStock}
                </ClayBadge>
              </div>
              <div className="space-y-1.5">
                {m.batches.map((b) => (
                  <div key={b.id} className="clay-card-sm px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
                    <span>Batch <strong>{b.batchNumber}</strong> • Exp: {formatDate(b.expiryDate)}</span>
                    <span className="font-bold">{b.quantityAvailable} units • {formatINR(b.sellingPrice)}</span>
                  </div>
                ))}
              </div>
              <ClayButton size="sm" variant="secondary" onClick={() => setBatchModalMed(m)}>
                <PackagePlus className="w-3.5 h-3.5" /> Add Stock Batch
              </ClayButton>
            </ClayCard>
          ))}
        </div>
      )}

      {tab === 'alerts' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <ClayCard className="space-y-2.5">
            <h3 className="text-base font-bold text-clay-navy flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500" /> Low / Out-of-Stock Medicines
            </h3>
            {!alerts?.lowOrOutOfStock?.length ? (
              <p className="text-xs text-clay-muted">All medicines are above reorder levels.</p>
            ) : (
              alerts.lowOrOutOfStock.map((a) => (
                <div key={a.medicineId} className="clay-card-sm p-3 text-xs flex justify-between items-center">
                  <div>
                    <p className="font-bold text-clay-navy">{a.brandName} ({a.genericName})</p>
                    <p className="text-clay-muted">Reorder at {a.reorderLevel}</p>
                  </div>
                  <ClayBadge tone="amber">{a.availableStock} left</ClayBadge>
                </div>
              ))
            )}
          </ClayCard>

          <ClayCard className="space-y-2.5">
            <h3 className="text-base font-bold text-clay-navy flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-500" /> Expiring Within 45 Days
            </h3>
            {!alerts?.expiringBatches?.length ? (
              <p className="text-xs text-clay-muted">No near-expiry batches detected.</p>
            ) : (
              alerts.expiringBatches.map((b) => (
                <div key={b.id} className="clay-card-sm p-3 text-xs flex justify-between items-center">
                  <div>
                    <p className="font-bold text-clay-navy">{b.medicine.brandName} — Batch {b.batchNumber}</p>
                    <p className="text-clay-muted">Expires: {formatDate(b.expiryDate)}</p>
                  </div>
                  <ClayBadge tone="red">{b.quantityAvailable} units</ClayBadge>
                </div>
              ))
            )}
          </ClayCard>
        </div>
      )}

      {/* Dispense Modal */}
      <ClayModal
        open={Boolean(dispenseModalRx)}
        onClose={() => setDispenseModalRx(null)}
        title={`Dispense Prescription — ${dispenseModalRx?.rxNumber || ''}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            dispenseMut.mutate();
          }}
          className="space-y-3"
        >
          {dispenseModalRx?.items?.map((it) => {
            const remaining = it.quantityPrescribed - it.quantityDispensed;
            const batches = it.medicine?.batches || [];
            return (
              <div key={it.id} className="clay-card-sm p-3 space-y-2">
                <div className="flex justify-between text-xs font-bold">
                  <span>{it.medicineName}</span>
                  <span>Remaining: {remaining}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <ClaySelect
                    label="Select Valid Batch"
                    value={selectedBatches[it.id] || ''}
                    onChange={(e) => setSelectedBatches({ ...selectedBatches, [it.id]: e.target.value })}
                    options={[
                      { value: '', label: '-- Select Batch --' },
                      ...batches.map((b) => ({
                        value: b.id,
                        label: `${b.batchNumber} (${b.quantityAvailable} avail, Exp ${formatDate(b.expiryDate)})`,
                      })),
                    ]}
                  />
                  <ClayInput
                    label="Quantity to Dispense"
                    type="number"
                    min="0"
                    max={remaining}
                    value={dispenseQtys[it.id] ?? 0}
                    onChange={(e) => setDispenseQtys({ ...dispenseQtys, [it.id]: e.target.value })}
                  />
                </div>
              </div>
            );
          })}
          <div className="flex justify-end gap-2 pt-2">
            <ClayButton variant="secondary" onClick={() => setDispenseModalRx(null)}>Cancel</ClayButton>
            <ClayButton type="submit" loading={dispenseMut.isPending}>Confirm Dispense & Generate Bill</ClayButton>
          </div>
        </form>
      </ClayModal>

      {/* Add Batch Modal */}
      <ClayModal
        open={Boolean(batchModalMed)}
        onClose={() => setBatchModalMed(null)}
        title={`Receive Stock Batch — ${batchModalMed?.brandName || ''}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addBatchMut.mutate();
          }}
          className="grid grid-cols-1 sm:grid-cols-2 gap-3"
        >
          <ClayInput label="Batch Number *" required value={batchForm.batchNumber} onChange={(e) => setBatchForm({ ...batchForm, batchNumber: e.target.value })} />
          <ClayInput label="Expiry Date *" type="date" required value={batchForm.expiryDate} onChange={(e) => setBatchForm({ ...batchForm, expiryDate: e.target.value })} />
          <ClayInput label="Purchase Price *" type="number" step="0.01" required value={batchForm.purchasePrice} onChange={(e) => setBatchForm({ ...batchForm, purchasePrice: e.target.value })} />
          <ClayInput label="Selling Price *" type="number" step="0.01" required value={batchForm.sellingPrice} onChange={(e) => setBatchForm({ ...batchForm, sellingPrice: e.target.value })} />
          <ClayInput label="Quantity *" type="number" required value={batchForm.quantityReceived} onChange={(e) => setBatchForm({ ...batchForm, quantityReceived: e.target.value })} />
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <ClayButton variant="secondary" onClick={() => setBatchModalMed(null)}>Cancel</ClayButton>
            <ClayButton type="submit" loading={addBatchMut.isPending}>Save Batch</ClayButton>
          </div>
        </form>
      </ClayModal>

      <ClayModal open={medModalOpen} onClose={() => setMedModalOpen(false)} title="Add Medicine to Formulary">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addMedicineMut.mutate();
          }}
          className="grid grid-cols-1 sm:grid-cols-2 gap-3"
        >
          <ClayInput label="Code *" required value={medForm.code} onChange={(e) => setMedForm({ ...medForm, code: e.target.value })} />
          <ClayInput label="Brand Name *" required value={medForm.brandName} onChange={(e) => setMedForm({ ...medForm, brandName: e.target.value })} />
          <ClayInput label="Generic Name *" required value={medForm.genericName} onChange={(e) => setMedForm({ ...medForm, genericName: e.target.value })} />
          <ClayInput label="Strength *" required placeholder="e.g. 500mg" value={medForm.strength} onChange={(e) => setMedForm({ ...medForm, strength: e.target.value })} />
          <ClayInput label="Dosage Form *" required value={medForm.dosageForm} onChange={(e) => setMedForm({ ...medForm, dosageForm: e.target.value })} />
          <ClayInput label="Manufacturer" value={medForm.manufacturer} onChange={(e) => setMedForm({ ...medForm, manufacturer: e.target.value })} />
          <ClayInput label="Reorder Level" type="number" value={medForm.reorderLevel} onChange={(e) => setMedForm({ ...medForm, reorderLevel: e.target.value })} />
          <ClayInput label="GST %" type="number" step="0.01" value={medForm.gstPercent} onChange={(e) => setMedForm({ ...medForm, gstPercent: e.target.value })} />
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <ClayButton variant="secondary" onClick={() => setMedModalOpen(false)}>Cancel</ClayButton>
            <ClayButton type="submit" loading={addMedicineMut.isPending}>Save Medicine</ClayButton>
          </div>
        </form>
      </ClayModal>
    </div>
  );
}
