import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Truck, ArrowDownUp } from 'lucide-react';
import { api } from '@/services/api';
import { formatDateTime, formatINR, getApiErrorMessage } from '@/utils/cn';
import { useUiStore } from '@/store/useUiStore';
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
import { PageHeader } from '@/components/ui/States';

export function Inventory() {
  const queryClient = useQueryClient();
  const { addToast } = useUiStore();
  const [tab, setTab] = useState('items');
  const [itemOpen, setItemOpen] = useState(false);
  const [supplierOpen, setSupplierOpen] = useState(false);
  const [poOpen, setPoOpen] = useState(false);
  const [newItem, setNewItem] = useState({ sku: '', name: '', unit: 'UNITS', quantityOnHand: 20, reorderLevel: 10, unitCost: 50, location: 'Main Store' });
  const [newSupplier, setNewSupplier] = useState({ code: '', name: '', contactPerson: '', phone: '', email: '', gstin: '' });
  const [newPo, setNewPo] = useState({ supplierId: '', inventoryItemId: '', quantityOrdered: 50, unitCost: 25 });

  const { data: items = [] } = useQuery({
    queryKey: ['inventory', 'items'],
    queryFn: async () => (await api.get('/inventory/items')).data.data,
  });
  const { data: suppliers = [] } = useQuery({
    queryKey: ['inventory', 'suppliers'],
    queryFn: async () => (await api.get('/inventory/suppliers')).data.data,
  });
  const { data: pos = [] } = useQuery({
    queryKey: ['inventory', 'pos'],
    queryFn: async () => (await api.get('/inventory/purchase-orders')).data.data,
  });
  const { data: movements = [] } = useQuery({
    queryKey: ['inventory', 'movements'],
    queryFn: async () => (await api.get('/inventory/movements')).data.data,
  });

  const addItemMut = useMutation({
    mutationFn: () => api.post('/inventory/items', newItem),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      setItemOpen(false);
      addToast({ title: 'Inventory Item Added' });
    },
    onError: (err) => addToast({ title: 'Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const createPoMut = useMutation({
    mutationFn: () => {
      const target = items.find((i) => i.id === newPo.inventoryItemId);
      return api.post('/inventory/purchase-orders', {
        supplierId: newPo.supplierId,
        items: [
          {
            inventoryItemId: target?.id,
            itemName: target?.name || 'Consumable Item',
            quantityOrdered: Number(newPo.quantityOrdered),
            unitCost: Number(newPo.unitCost),
          },
        ],
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      setPoOpen(false);
      addToast({ title: 'Purchase Order Issued' });
    },
    onError: (err) => addToast({ title: 'Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const addSupplierMut = useMutation({
    mutationFn: () => api.post('/inventory/suppliers', newSupplier),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory', 'suppliers'] });
      setSupplierOpen(false);
      setNewSupplier({ code: '', name: '', contactPerson: '', phone: '', email: '', gstin: '' });
      addToast({ title: 'Supplier Added' });
    },
    onError: (err) => addToast({ title: 'Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const receivePoMut = useMutation({
    mutationFn: (id) => api.post(`/inventory/purchase-orders/${id}/receive`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      addToast({ title: 'Goods Received', message: 'Inventory balances and ledger updated.' });
    },
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Inventory & Suppliers"
        subtitle="Hospital consumables, supplier directory, purchase orders & immutable stock ledger"
        actions={
          <div className="flex flex-wrap gap-2">
            <ClayButton variant="secondary" onClick={() => setSupplierOpen(true)}>
              <Plus className="w-4 h-4" /> Add Supplier
            </ClayButton>
            <ClayButton variant="secondary" onClick={() => setItemOpen(true)}>
              <Plus className="w-4 h-4" /> Add Item
            </ClayButton>
            {suppliers.length > 0 && items.length > 0 && (
              <ClayButton
                onClick={() => {
                  setNewPo({
                    supplierId: suppliers[0].id,
                    inventoryItemId: items[0].id,
                    quantityOrdered: 50,
                    unitCost: Number(items[0].unitCost || 20),
                  });
                  setPoOpen(true);
                }}
              >
                <Truck className="w-4 h-4" /> New Purchase Order
              </ClayButton>
            )}
          </div>
        }
      />

      <ClayTabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { value: 'items', label: `Items (${items.length})` },
          { value: 'pos', label: `Purchase Orders (${pos.length})` },
          { value: 'suppliers', label: `Suppliers (${suppliers.length})` },
          { value: 'ledger', label: `Stock Ledger (${movements.length})` },
        ]}
      />

      {tab === 'items' && (
        <ClayTableContainer
          columns={[
            { key: 'sku', header: 'SKU', render: (r) => <ClayBadge tone="teal">{r.sku}</ClayBadge> },
            { key: 'name', header: 'Item Name', render: (r) => <span className="font-bold">{r.name}</span> },
            { key: 'quantityOnHand', header: 'On Hand', render: (r) => <ClayBadge tone={r.quantityOnHand <= r.reorderLevel ? 'amber' : 'mint'}>{r.quantityOnHand} {r.unit}</ClayBadge> },
            { key: 'reorderLevel', header: 'Reorder At' },
            { key: 'unitCost', header: 'Unit Cost', render: (r) => formatINR(r.unitCost) },
            { key: 'location', header: 'Location' },
          ]}
          rows={items}
        />
      )}

      {tab === 'pos' && (
        <div className="space-y-3">
          {pos.map((po) => (
            <ClayCard key={po.id} className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-extrabold text-clay-navy">{po.poNumber}</span>
                  <ClayBadge tone={statusTone(po.status)}>{po.status}</ClayBadge>
                </div>
                <p className="text-xs text-clay-muted">
                  Supplier: {po.supplier.name} • Total: {formatINR(po.totalAmount)}
                </p>
              </div>
              {po.status !== 'RECEIVED' && (
                <ClayButton size="sm" onClick={() => receivePoMut.mutate(po.id)}>
                  Receive Goods (GRN)
                </ClayButton>
              )}
            </ClayCard>
          ))}
        </div>
      )}

      {tab === 'suppliers' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {suppliers.map((s) => (
            <ClayCard key={s.id} className="space-y-1 text-sm">
              <div className="flex justify-between">
                <span className="font-bold text-clay-navy">{s.name}</span>
                <ClayBadge tone="teal">{s.code}</ClayBadge>
              </div>
              <p className="text-xs text-clay-muted">{s.contactPerson} • {s.phone} • {s.email}</p>
              <p className="text-xs text-clay-muted">GSTIN: {s.gstin || '-'}</p>
            </ClayCard>
          ))}
        </div>
      )}

      {tab === 'ledger' && (
        <ClayTableContainer
          columns={[
            { key: 'createdAt', header: 'Timestamp', render: (r) => <span className="text-xs">{formatDateTime(r.createdAt)}</span> },
            { key: 'movementType', header: 'Movement', render: (r) => <ClayBadge tone="sky"><ArrowDownUp className="w-3 h-3" /> {r.movementType}</ClayBadge> },
            {
              key: 'item',
              header: 'Item / Batch',
              render: (r) =>
                r.medicineBatch
                  ? `${r.medicineBatch.medicine.brandName} (${r.medicineBatch.batchNumber})`
                  : r.inventoryItem?.name || '-',
            },
            { key: 'quantityChange', header: 'Qty Δ', render: (r) => <span className="font-bold">{r.quantityChange > 0 ? `+${r.quantityChange}` : r.quantityChange}</span> },
            { key: 'balanceAfter', header: 'Balance After' },
            { key: 'reason', header: 'Reason' },
          ]}
          rows={movements}
        />
      )}

      <ClayModal open={itemOpen} onClose={() => setItemOpen(false)} title="Add Inventory Item">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addItemMut.mutate();
          }}
          className="grid grid-cols-1 sm:grid-cols-2 gap-3"
        >
          <ClayInput label="SKU *" required value={newItem.sku} onChange={(e) => setNewItem({ ...newItem, sku: e.target.value })} />
          <ClayInput label="Item Name *" required value={newItem.name} onChange={(e) => setNewItem({ ...newItem, name: e.target.value })} />
          <ClayInput label="Unit" value={newItem.unit} onChange={(e) => setNewItem({ ...newItem, unit: e.target.value })} />
          <ClayInput label="Opening Qty" type="number" value={newItem.quantityOnHand} onChange={(e) => setNewItem({ ...newItem, quantityOnHand: e.target.value })} />
          <ClayInput label="Reorder Level" type="number" value={newItem.reorderLevel} onChange={(e) => setNewItem({ ...newItem, reorderLevel: e.target.value })} />
          <ClayInput label="Unit Cost" type="number" step="0.01" value={newItem.unitCost} onChange={(e) => setNewItem({ ...newItem, unitCost: e.target.value })} />
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <ClayButton variant="secondary" onClick={() => setItemOpen(false)}>Cancel</ClayButton>
            <ClayButton type="submit" loading={addItemMut.isPending}>Save Item</ClayButton>
          </div>
        </form>
      </ClayModal>

      <ClayModal open={poOpen} onClose={() => setPoOpen(false)} title="Create Purchase Order">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createPoMut.mutate();
          }}
          className="space-y-3"
        >
          <ClaySelect label="Supplier" value={newPo.supplierId} onChange={(e) => setNewPo({ ...newPo, supplierId: e.target.value })} options={suppliers.map((s) => ({ value: s.id, label: s.name }))} />
          <ClaySelect label="Item" value={newPo.inventoryItemId} onChange={(e) => setNewPo({ ...newPo, inventoryItemId: e.target.value })} options={items.map((i) => ({ value: i.id, label: i.name }))} />
          <ClayInput label="Quantity Ordered" type="number" value={newPo.quantityOrdered} onChange={(e) => setNewPo({ ...newPo, quantityOrdered: e.target.value })} />
          <ClayInput label="Unit Cost (INR)" type="number" step="0.01" value={newPo.unitCost} onChange={(e) => setNewPo({ ...newPo, unitCost: e.target.value })} />
          <div className="flex justify-end gap-2">
            <ClayButton variant="secondary" onClick={() => setPoOpen(false)}>Cancel</ClayButton>
            <ClayButton type="submit" loading={createPoMut.isPending}>Issue Purchase Order</ClayButton>
          </div>
        </form>
      </ClayModal>

      <ClayModal open={supplierOpen} onClose={() => setSupplierOpen(false)} title="Add Medical / Store Supplier">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addSupplierMut.mutate();
          }}
          className="grid grid-cols-1 sm:grid-cols-2 gap-3"
        >
          <ClayInput label="Code *" required value={newSupplier.code} onChange={(e) => setNewSupplier({ ...newSupplier, code: e.target.value })} />
          <ClayInput label="Supplier Name *" required value={newSupplier.name} onChange={(e) => setNewSupplier({ ...newSupplier, name: e.target.value })} />
          <ClayInput label="Contact Person" value={newSupplier.contactPerson} onChange={(e) => setNewSupplier({ ...newSupplier, contactPerson: e.target.value })} />
          <ClayInput label="Phone" value={newSupplier.phone} onChange={(e) => setNewSupplier({ ...newSupplier, phone: e.target.value })} />
          <ClayInput label="Email" type="email" value={newSupplier.email} onChange={(e) => setNewSupplier({ ...newSupplier, email: e.target.value })} />
          <ClayInput label="GSTIN" value={newSupplier.gstin} onChange={(e) => setNewSupplier({ ...newSupplier, gstin: e.target.value })} />
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <ClayButton variant="secondary" onClick={() => setSupplierOpen(false)}>Cancel</ClayButton>
            <ClayButton type="submit" loading={addSupplierMut.isPending}>Save Supplier</ClayButton>
          </div>
        </form>
      </ClayModal>
    </div>
  );
}
