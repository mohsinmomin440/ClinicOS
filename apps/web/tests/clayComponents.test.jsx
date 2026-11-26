import '@testing-library/jest-dom/vitest';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ClayStatCard, ClayBadge, ClayButton, ClayTableContainer } from '@/components/clay';
import { Users } from 'lucide-react';

describe('ClinicOS Claymorphism UI Components', () => {
  it('renders ClayStatCard with KPI values and trend delta', () => {
    render(
      <ClayStatCard
        label="Total Patients"
        value="12,580"
        deltaText="+12%"
        tone="teal"
        icon={Users}
      />
    );
    expect(screen.getByText('Total Patients')).toBeInTheDocument();
    expect(screen.getByText('12,580')).toBeInTheDocument();
    expect(screen.getByText('+12%')).toBeInTheDocument();
  });

  it('renders ClayBadge, ClayButton, and responsive ClayTableContainer', () => {
    render(
      <>
        <ClayBadge tone="mint">Confirmed</ClayBadge>
        <ClayButton>Book Appointment</ClayButton>
        <ClayTableContainer
          columns={[{ key: 'name', header: 'Patient' }]}
          rows={[{ id: '1', name: 'Sarah Johnson' }]}
          renderMobileCard={(r) => <span>Mobile: {r.name}</span>}
        />
      </>
    );
    expect(screen.getByText('Confirmed')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Book Appointment' })).toBeInTheDocument();
    expect(screen.getByText('Sarah Johnson')).toBeInTheDocument();
    expect(screen.getByText('Mobile: Sarah Johnson')).toBeInTheDocument();
  });
});
