import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck } from 'lucide-react';
import { api } from '@/services/api';
import { formatDateTime } from '@/utils/cn';
import { useUiStore } from '@/store/useUiStore';
import { ClayCard, ClayButton, ClayNotification } from '@/components/clay';
import { PageHeader, EmptyState, SkeletonTable } from '@/components/ui/States';

export function Notifications() {
  const queryClient = useQueryClient();
  const { setUnreadCount, addToast } = useUiStore();

  const { data, isLoading } = useQuery({
    queryKey: ['notifications'],
    queryFn: async () => {
      const res = await api.get('/notifications');
      setUnreadCount(res.data.data.unreadCount ?? 0);
      return res.data.data;
    },
  });

  const markOne = useMutation({
    mutationFn: (id) => api.patch(`/notifications/${id}/read`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const markAll = useMutation({
    mutationFn: () => api.post('/notifications/mark-all-read'),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      addToast({ title: 'Notifications cleared', message: 'All notifications marked as read.' });
    },
  });

  const items = data?.items || [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Notification Center"
        subtitle={`Persisted real-time hospital alerts (${data?.unreadCount || 0} unread)`}
        actions={
          <ClayButton
            variant="secondary"
            size="sm"
            loading={markAll.isPending}
            onClick={() => markAll.mutate()}
          >
            <CheckCheck className="w-4 h-4" /> Mark All Read
          </ClayButton>
        }
      />

      {isLoading ? (
        <SkeletonTable rows={4} />
      ) : !items.length ? (
        <ClayCard>
          <EmptyState
            icon={Bell}
            title="You are all caught up"
            description="Real-time alerts from appointments, laboratory verifications, pharmacy, and billing appear here."
          />
        </ClayCard>
      ) : (
        <ClayCard className="space-y-2.5">
          {items.map((n) => (
            <ClayNotification
              key={n.id}
              title={n.title}
              message={n.message}
              time={`${n.category} • ${formatDateTime(n.createdAt)}`}
              isRead={n.isRead}
              onClick={() => {
                if (!n.isRead) markOne.mutate(n.id);
              }}
            />
          ))}
        </ClayCard>
      )}
    </div>
  );
}
