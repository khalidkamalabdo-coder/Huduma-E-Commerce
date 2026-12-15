import { requestJson } from './requestJson';

export const buyerService = {
  getAccount: () => requestJson('/api/buyer/account'),
  updateAccount: (account) => requestJson('/api/buyer/account', {
    method: 'PATCH',
    body: JSON.stringify(account),
  }),
  updateProfilePhoto: (formData) => requestJson('/api/users/me', {
    method: 'PATCH',
    body: formData,
  }),
  changePassword: (passwords) => requestJson('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify(passwords),
  }),
  getTrendingProducts: () => requestJson('/api/buyer/trending'),
  getWishlist: () => requestJson('/api/buyer/wishlist'),
  addWishlistItem: (productId) => requestJson('/api/buyer/wishlist', {
    method: 'POST',
    body: JSON.stringify({ productId }),
  }),
  removeWishlistItem: (productId) => requestJson(`/api/buyer/wishlist/${productId}`, {
    method: 'DELETE',
  }),
  getAddresses: () => requestJson('/api/buyer/addresses'),
  createAddress: (address) => requestJson('/api/buyer/addresses', {
    method: 'POST',
    body: JSON.stringify(address),
  }),
  updateAddress: (addressId, address) => requestJson(`/api/buyer/addresses/${addressId}`, {
    method: 'PATCH',
    body: JSON.stringify(address),
  }),
  removeAddress: (addressId) => requestJson(`/api/buyer/addresses/${addressId}`, {
    method: 'DELETE',
  }),
};
