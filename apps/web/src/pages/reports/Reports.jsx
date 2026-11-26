import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, Download, FileSpreadsheet } from 'lucide-react';
import { api } from '@/services/api';
import { getApiErrorMessage } from '@/utils/cn';
import { useUiStore } from '@/store/useUiStore';
import {
  ClayCard,
  ClayButton,
  ClayInput,
  ClaySelect,
  ClayTableContainer,
} from '@/components/clay';
import { PageHeader, SkeletonTable, EmptyState } from '@/components/ui/States';

const REPORT_TYPES = [
  { value: 'revenue', label: 'Revenue & Collections Report' },
  { value: 'appointments', label: 'Appointments Report' },
  { value: 'patients', label: 'Patient Registration Report' },
  { value: 'doctor-performance', label: 'Doctor Performance Report' },
  { value: 'outstanding', label: 'Outstanding Invoices Report' },
  { value: 'laboratory', label: 'Laboratory Turnaround Report' },
  { value: 'pharmacy-sales', label: 'Pharmacy Sales Report' },
  { value: 'inventory', label: 'Inventory Stock Report' },
  { value: 'bed-occupancy', label: 'Bed Occupancy Report' },
  { value: 'admissions', label: 'IPD Admissions & Discharges' },
];

export function Reports() {
  const { addToast } = useUiStore();
  const [reportType, setReportType] = useState('revenue');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [departmentId, setDepartmentId] = useState('');

  const { data: departments = [] } = useQuery({
    queryKey: ['departments'],
    queryFn: async () => (await api.get('/admin/departments')).data.data,
  });

  const buildParams = (format = 'json') => {
    const params = new URLSearchParams({ format });
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (departmentId) params.set('departmentId', departmentId);
    return params.toString();
  };

  const { data, isLoading } = useQuery({
    queryKey: ['reports', reportType, from, to, departmentId],
    queryFn: async () => (await api.get(`/reports/${reportType}?${buildParams('json')}`)).data.data,
  });

  const exportFile = async (format) => {
    try {
      const res = await api.get(`/reports/${reportType}?${buildParams(format)}`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `clinicos-${reportType}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      addToast({ title: 'Export Failed', message: getApiErrorMessage(err), type: 'warning' });
    }
  };

  const columns = (data?.columns || []).map((c) => ({ key: c, header: c }));

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reports & Hospital Analytics"
        subtitle="Live database reports with filters and CSV / PDF exports"
        actions={
          <div className="flex flex-wrap gap-2">
            <ClayButton variant="secondary" size="sm" onClick={() => exportFile('csv')}>
              <FileSpreadsheet className="w-4 h-4" /> Export CSV
            </ClayButton>
            <ClayButton size="sm" onClick={() => exportFile('pdf')}>
              <Download className="w-4 h-4" /> Export PDF
            </ClayButton>
          </div>
        }
      />

      <ClayCard className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <ClaySelect
          label="Report Module"
          value={reportType}
          onChange={(e) => setReportType(e.target.value)}
          options={REPORT_TYPES}
        />
        <ClayInput label="From Date" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <ClayInput label="To Date" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        <ClaySelect
          label="Department Filter"
          value={departmentId}
          onChange={(e) => setDepartmentId(e.target.value)}
          options={[{ value: '', label: 'All Departments' }, ...departments.map((d) => ({ value: d.id, label: d.name }))]}
        />
      </ClayCard>

      {isLoading ? (
        <SkeletonTable rows={5} />
      ) : (
        <ClayTableContainer
          columns={columns}
          rows={data?.rows || []}
          emptyState={<EmptyState icon={BarChart3} title="No records match these filters" />}
        />
      )}
    </div>
  );
}
