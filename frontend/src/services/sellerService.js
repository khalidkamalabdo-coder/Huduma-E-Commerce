import { requestJson } from './requestJson';

export const sellerService = {
  getSellerApplication: () => requestJson('/api/auth/seller/application'),
  getOrders: () => requestJson('/api/orders'),
  updateOrderStatus: (orderId, status) => requestJson(`/api/orders/${orderId}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  }),
  getProductManagementAccess: () => requestJson('/api/auth/products/manage'),
  getProducts: ({ q = '', category = '', status = 'all', page = 1, limit = 20 } = {}) => {
    const query = new URLSearchParams({ q, category, status, page: String(page), limit: String(limit) });
    return requestJson(`/api/auth/products/manage?${query}`);
  },
  getCategories: () => requestJson('/api/marketplace/categories'),
  createProduct: (product) => requestJson('/api/products', {
    method: 'POST',
    body: JSON.stringify(product),
  }),
  updateProduct: (productId, updates) => requestJson(`/api/products/${productId}`, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  }),
  deleteProduct: (productId) => requestJson(`/api/products/${productId}`, {
    method: 'DELETE',
  }),
  uploadProductImage: (file) => {
    const formData = new FormData();
    formData.append('image', file);
    return requestJson('/api/products/image', {
      method: 'POST',
      body: formData,
    });
  },
  getCommissionLedger: () => requestJson('/api/auth/seller/commission-ledger'),
};
