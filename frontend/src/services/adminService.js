import { requestJson } from './requestJson';

export const adminService = {
  getDashboardOverview: async () => {
    const [me, users, stats, logs] = await Promise.all([
      requestJson('/api/auth/me'),
      requestJson('/api/auth/admin/users'),
      requestJson('/api/auth/admin/stats'),
      requestJson('/api/auth/admin/audit-logs?limit=100'),
    ]);
    return { me, users, stats, logs };
  },
  getCommissionLedger: () => requestJson('/api/auth/admin/commission-ledger'),
  getSellerApplications: (status = 'all') =>
    requestJson(`/api/auth/admin/seller-applications?status=${encodeURIComponent(status)}`),
  reviewSellerApplication: (applicationId, data) =>
    requestJson(`/api/auth/admin/seller-applications/${applicationId}/review`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
};
