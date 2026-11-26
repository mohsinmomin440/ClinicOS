import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { FlaskConical, TestTube2, CheckCircle2, FileDown, Plus } from 'lucide-react';
import { api } from '@/services/api';
import { formatDateTime, formatINR, getApiErrorMessage } from '@/utils/cn';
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
  ClayTableContainer,
  statusTone,
} from '@/components/clay';
import { PageHeader, SkeletonTable, EmptyState } from '@/components/ui/States';

export function Laboratory() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuthStore();
  const { addToast } = useUiStore();
  const [tab, setTab] = useState('orders');

  const [resultModalOrder, setResultModalOrder] = useState(null);
  const [resultValues, setResultValues] = useState({});
  const [newOrderOpen, setNewOrderOpen] = useState(false);
  const [newOrder, setNewOrder] = useState({ patientId: '', testId: '', priority: 'ROUTINE', clinicalNotes: '' });
  const [newTestOpen, setNewTestOpen] = useState(false);
  const [newTest, setNewTest] = useState({
    code: '',
    name: '',
    category: 'Hematology',
    sampleType: 'Blood',
    unit: '',
    refRangeMin: '',
    refRangeMax: '',
    refRangeText: '',
    price: 500,
  });

  const { data: orders = [], isLoading } = useQuery({
    queryKey: ['laboratory', 'orders'],
    queryFn: async () => (await api.get('/laboratory/orders?limit=50')).data.data,
  });

  const { data: tests = [] } = useQuery({
    queryKey: ['laboratory', 'tests'],
    queryFn: async () => (await api.get('/laboratory/tests')).data.data,
  });

  const { data: patients = [] } = useQuery({
    queryKey: ['patients-select'],
    queryFn: async () => (await api.get('/patients?limit=100')).data.data,
  });

  const createOrderMut = useMutation({
    mutationFn: () =>
      api.post('/laboratory/orders', {
        patientId: newOrder.patientId,
        priority: newOrder.priority,
        clinicalNotes: newOrder.clinicalNotes,
        testIds: [newOrder.testId],
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['laboratory'] });
      setNewOrderOpen(false);
      addToast({ title: 'Lab Order Created', message: `${res.data.data.orderNumber} sent to Lab.` });
    },
    onError: (err) => addToast({ title: 'Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const createTestMut = useMutation({
    mutationFn: () =>
      api.post('/laboratory/tests', {
        ...newTest,
        refRangeMin: newTest.refRangeMin !== '' ? Number(newTest.refRangeMin) : null,
        refRangeMax: newTest.refRangeMax !== '' ? Number(newTest.refRangeMax) : null,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['laboratory', 'tests'] });
      setNewTestOpen(false);
      setNewTest({ code: '', name: '', category: 'Hematology', sampleType: 'Blood', unit: '', refRangeMin: '', refRangeMax: '', refRangeText: '', price: 500 });
      addToast({ title: 'Lab Test Added to Catalog' });
    },
    onError: (err) => addToast({ title: 'Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const collectMut = useMutation({
    mutationFn: (orderId) => api.post(`/laboratory/orders/${orderId}/collect-sample`, {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['laboratory'] });
      addToast({ title: 'Sample Collected', message: 'Barcode marked collected.' });
    },
    onError: (err) => addToast({ title: 'Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const submitResultMut = useMutation({
    mutationFn: () =>
      api.post(`/laboratory/orders/${resultModalOrder.id}/results`, {
        results: resultModalOrder.items.map((item) => ({
          orderItemId: item.id,
          valueText: resultValues[item.id] || '',
          numericValue: Number.isFinite(Number(resultValues[item.id])) ? Number(resultValues[item.id]) : null,
        })),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['laboratory'] });
      setResultModalOrder(null);
      addToast({ title: 'Results Entered', message: 'Submitted for authorized reviewer verification.' });
    },
    onError: (err) => addToast({ title: 'Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const verifyMut = useMutation({
    mutationFn: (orderId) =>
      api.post(`/laboratory/orders/${orderId}/verify`, { summaryNotes: 'Verified and approved.' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['laboratory'] });
      addToast({ title: 'Report Verified', message: 'Doctor & patient notified.' });
    },
    onError: (err) => addToast({ title: 'Verification Blocked', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const openReportPdf = async (order) => {
    try {
      const res = await api.get(`/laboratory/orders/${order.id}/report/pdf`, { responseType: 'blob' });
      window.open(URL.createObjectURL(res.data), '_blank');
    } catch (err) {
      addToast({ title: 'PDF Unavailable', message: getApiErrorMessage(err), type: 'warning' });
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Laboratory Management"
        subtitle="Test catalog, sample tracking, result entry & authorized verification workflow"
        actions={
          hasPermission(PERMISSIONS.LAB_ORDER_CREATE) && (
            <ClayButton
              onClick={() => {
                setNewOrder({
                  patientId: patients[0]?.id || '',
                  testId: tests[0]?.id || '',
                  priority: 'ROUTINE',
                  clinicalNotes: '',
                });
                setNewOrderOpen(true);
              }}
            >
              <Plus className="w-4 h-4" /> Create Lab Order
            </ClayButton>
          )
        }
      />

      <ClayTabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { value: 'orders', label: `Lab Orders (${orders.length})` },
          { value: 'catalog', label: `Test Catalog (${tests.length})` },
        ]}
      />

      {tab === 'orders' &&
        (isLoading ? (
          <SkeletonTable rows={5} />
        ) : !orders.length ? (
          <ClayCard><EmptyState icon={FlaskConical} title="No laboratory orders" /></ClayCard>
        ) : (
          <div className="space-y-3">
            {orders.map((order) => (
              <ClayCard key={order.id} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-extrabold text-clay-navy">{order.orderNumber}</span>
                      <ClayBadge tone={statusTone(order.priority)}>{order.priority}</ClayBadge>
                      <ClayBadge tone={statusTone(order.status)}>{order.status}</ClayBadge>
                    </div>
                    <p className="text-xs text-clay-muted mt-0.5">
                      Patient: <strong>{order.patient.firstName} {order.patient.lastName}</strong> ({order.patient.uhid}) • Dr. {order.doctor.user.firstName} {order.doctor.user.lastName} • {formatDateTime(order.orderedAt)}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {['ORDERED', 'SAMPLE_PENDING'].includes(order.status) &&
                      hasPermission(PERMISSIONS.LAB_SAMPLE_COLLECT) && (
                        <ClayButton size="sm" variant="softTeal" onClick={() => collectMut.mutate(order.id)}>
                          <TestTube2 className="w-3.5 h-3.5" /> Collect Sample
                        </ClayButton>
                      )}
                    {['COLLECTED', 'PROCESSING', 'UNDER_REVIEW', 'RESULT_ENTERED'].includes(order.status) &&
                      hasPermission(PERMISSIONS.LAB_RESULT_ENTER) && (
                        <ClayButton
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            const init = {};
                            order.items.forEach((it) => {
                              init[it.id] = it.result?.valueText || '';
                            });
                            setResultValues(init);
                            setResultModalOrder(order);
                          }}
                        >
                          Enter Results
                        </ClayButton>
                      )}
                    {['RESULT_ENTERED', 'UNDER_REVIEW'].includes(order.status) &&
                      hasPermission(PERMISSIONS.LAB_RESULT_VERIFY) && (
                        <ClayButton size="sm" onClick={() => verifyMut.mutate(order.id)}>
                          <CheckCircle2 className="w-3.5 h-3.5" /> Verify & Publish
                        </ClayButton>
                      )}
                    {order.status === 'VERIFIED' && (
                      <ClayButton size="sm" variant="secondary" onClick={() => openReportPdf(order)}>
                        <FileDown className="w-3.5 h-3.5" /> Verified Report PDF
                      </ClayButton>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {order.items.map((item) => (
                    <div key={item.id} className="clay-card-sm p-3 text-xs flex items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-clay-navy">{item.testNameSnapshot}</p>
                        <p className="text-clay-muted">Ref: {item.labTest?.refRangeText || '-'}</p>
                      </div>
                      {item.result ? (
                        <div className="text-right">
                          <p className="font-bold text-sm text-clay-navy">
                            {item.result.valueText} {item.result.unit}
                          </p>
                          <ClayBadge tone={statusTone(item.result.abnormalFlag)}>
                            {item.result.abnormalFlag}
                          </ClayBadge>
                        </div>
                      ) : (
                        <ClayBadge tone="slate">Pending Result</ClayBadge>
                      )}
                    </div>
                  ))}
                </div>
              </ClayCard>
            ))}
          </div>
        ))}

      {tab === 'catalog' && (
        <div className="space-y-4">
          {hasPermission(PERMISSIONS.LAB_CATALOG_MANAGE) && (
            <div className="flex justify-end">
              <ClayButton onClick={() => setNewTestOpen(true)}>
                <Plus className="w-4 h-4" /> Add Lab Test
              </ClayButton>
            </div>
          )}
          <ClayTableContainer
            columns={[
              { key: 'code', header: 'Code', render: (t) => <ClayBadge tone="teal">{t.code}</ClayBadge> },
              { key: 'name', header: 'Test Name', render: (t) => <span className="font-bold">{t.name}</span> },
              { key: 'category', header: 'Category' },
              { key: 'sampleType', header: 'Sample' },
              { key: 'refRangeText', header: 'Reference Range', render: (t) => t.refRangeText || '-' },
              { key: 'price', header: 'Price', render: (t) => formatINR(t.price) },
            ]}
            rows={tests}
          />
        </div>
      )}

      {/* Enter Results Modal */}
      <ClayModal
        open={Boolean(resultModalOrder)}
        onClose={() => setResultModalOrder(null)}
        title={`Enter Lab Results — ${resultModalOrder?.orderNumber || ''}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitResultMut.mutate();
          }}
          className="space-y-3"
        >
          {resultModalOrder?.items?.map((item) => (
            <ClayInput
              key={item.id}
              label={`${item.testNameSnapshot} (${item.labTest?.unit || 'value'}) — Ref: ${item.labTest?.refRangeText || 'N/A'}`}
              required
              value={resultValues[item.id] || ''}
              onChange={(e) => setResultValues({ ...resultValues, [item.id]: e.target.value })}
            />
          ))}
          <div className="flex justify-end gap-2 pt-2">
            <ClayButton variant="secondary" onClick={() => setResultModalOrder(null)}>Cancel</ClayButton>
            <ClayButton type="submit" loading={submitResultMut.isPending}>Submit for Verification</ClayButton>
          </div>
        </form>
      </ClayModal>

      {/* New Lab Order Modal */}
      <ClayModal open={newOrderOpen} onClose={() => setNewOrderOpen(false)} title="Create Laboratory Order">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createOrderMut.mutate();
          }}
          className="space-y-3.5"
        >
          <ClaySelect
            label="Patient *"
            value={newOrder.patientId}
            onChange={(e) => setNewOrder({ ...newOrder, patientId: e.target.value })}
            options={patients.map((p) => ({ value: p.id, label: `${p.firstName} ${p.lastName} (${p.uhid})` }))}
          />
          <ClaySelect
            label="Test *"
            value={newOrder.testId}
            onChange={(e) => setNewOrder({ ...newOrder, testId: e.target.value })}
            options={tests.map((t) => ({ value: t.id, label: `${t.name} (${formatINR(t.price)})` }))}
          />
          <ClaySelect
            label="Priority"
            value={newOrder.priority}
            onChange={(e) => setNewOrder({ ...newOrder, priority: e.target.value })}
            options={[
              { value: 'ROUTINE', label: 'ROUTINE' },
              { value: 'URGENT', label: 'URGENT' },
              { value: 'STAT', label: 'STAT' },
            ]}
          />
          <ClayInput
            label="Clinical Notes"
            value={newOrder.clinicalNotes}
            onChange={(e) => setNewOrder({ ...newOrder, clinicalNotes: e.target.value })}
          />
          <div className="flex justify-end gap-2 pt-2">
            <ClayButton variant="secondary" onClick={() => setNewOrderOpen(false)}>Cancel</ClayButton>
            <ClayButton type="submit" loading={createOrderMut.isPending}>Submit Order</ClayButton>
          </div>
        </form>
      </ClayModal>

      <ClayModal open={newTestOpen} onClose={() => setNewTestOpen(false)} title="Add Laboratory Test to Catalog">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createTestMut.mutate();
          }}
          className="grid grid-cols-1 sm:grid-cols-2 gap-3"
        >
          <ClayInput label="Test Code *" required value={newTest.code} onChange={(e) => setNewTest({ ...newTest, code: e.target.value })} />
          <ClayInput label="Test Name *" required value={newTest.name} onChange={(e) => setNewTest({ ...newTest, name: e.target.value })} />
          <ClayInput label="Category *" required value={newTest.category} onChange={(e) => setNewTest({ ...newTest, category: e.target.value })} />
          <ClayInput label="Sample Type *" required value={newTest.sampleType} onChange={(e) => setNewTest({ ...newTest, sampleType: e.target.value })} />
          <ClayInput label="Unit" value={newTest.unit} onChange={(e) => setNewTest({ ...newTest, unit: e.target.value })} />
          <ClayInput label="Price (INR) *" type="number" step="0.01" required value={newTest.price} onChange={(e) => setNewTest({ ...newTest, price: e.target.value })} />
          <ClayInput label="Ref Range Min" type="number" step="0.001" value={newTest.refRangeMin} onChange={(e) => setNewTest({ ...newTest, refRangeMin: e.target.value })} />
          <ClayInput label="Ref Range Max" type="number" step="0.001" value={newTest.refRangeMax} onChange={(e) => setNewTest({ ...newTest, refRangeMax: e.target.value })} />
          <ClayInput label="Ref Range Display Text" containerClassName="sm:col-span-2" value={newTest.refRangeText} onChange={(e) => setNewTest({ ...newTest, refRangeText: e.target.value })} />
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <ClayButton variant="secondary" onClick={() => setNewTestOpen(false)}>Cancel</ClayButton>
            <ClayButton type="submit" loading={createTestMut.isPending}>Add Lab Test</ClayButton>
          </div>
        </form>
      </ClayModal>
    </div>
  );
}
