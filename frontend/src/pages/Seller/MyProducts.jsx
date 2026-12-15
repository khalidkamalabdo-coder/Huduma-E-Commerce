import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { BACKEND_URL } from '../../Auth/authApi';
import { sellerService } from '../../services/sellerService';

const EMPTY_FORM = {
  name: '',
  price: '',
  description: '',
  category: '',
  stock: '0',
  publicationStatus: 'published',
  image: '',
  inventoryReason: '',
};
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const SUPPORTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
const productId = (product) => String(product?._id || product?.id || '');
const imageSource = (image) => image?.startsWith('/uploads/')
  ? `${BACKEND_URL}${image}`
  : image || '';
const productStatus = (product) => {
  if (product.isActive === false) return 'Unavailable';
  return product.publicationStatus === 'draft' ? 'Draft' : 'Published';
};

export default function MyProducts() {
  const [application, setApplication] = useState(null);
  const [applicationLoading, setApplicationLoading] = useState(true);
  const [applicationError, setApplicationError] = useState('');
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [searchText, setSearchText] = useState('');
  const [filters, setFilters] = useState({ q: '', category: '', status: 'all', page: 1 });
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState('');
  const [form, setForm] = useState(EMPTY_FORM);
  const [imageFile, setImageFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    sellerService.getSellerApplication()
      .then((result) => {
        if (active) setApplication(result.data || null);
      })
      .catch((loadError) => {
        if (active) setApplicationError(loadError.message || 'Unable to verify your seller application.');
      })
      .finally(() => {
        if (active) setApplicationLoading(false);
      });
    return () => { active = false; };
  }, []);

  const isApprovedSeller = application?.status === 'approved';

  useEffect(() => {
    if (applicationLoading || !isApprovedSeller) return undefined;
    let active = true;
    sellerService.getCategories()
      .then((result) => {
        if (active) setCategories(Array.isArray(result.categories) ? result.categories : []);
      })
      .catch((loadError) => {
        if (active) setError(loadError.message || 'Unable to load marketplace categories.');
      });
    return () => { active = false; };
  }, [applicationLoading, isApprovedSeller]);

  useEffect(() => {
    if (applicationLoading || !isApprovedSeller) return undefined;
    let active = true;
    sellerService.getProducts(filters)
      .then((result) => {
        if (!active) return;
        setProducts(Array.isArray(result.data) ? result.data : []);
        setPagination(result.pagination || { page: filters.page, pages: 1, total: 0 });
        setError('');
      })
      .catch((loadError) => {
        if (active) setError(loadError.message || 'Unable to load your products.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [filters, applicationLoading, isApprovedSeller]);

  useEffect(() => {
    if (filters.q === searchText) return undefined;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setFilters((current) => ({ ...current, q: searchText, page: 1 }));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchText, filters.q]);

  useEffect(() => () => {
    if (previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const categoryNames = useMemo(() => categories.map((item) => item.name), [categories]);
  const applicationStatus = typeof application?.status === 'string' ? application.status : '';
  const statusHeading = {
    pending: 'Pending approval',
    under_review: 'Application under review',
    rejected: 'Application not approved',
    suspended: 'Seller access suspended',
    draft: 'Finish your seller application',
  }[applicationStatus] || 'Apply to become a seller';
  const statusMessage = {
    pending: 'Your application has been submitted. Product management will be available after an administrator approves it.',
    under_review: 'An administrator is reviewing your application. Product management will be available after approval.',
    rejected: 'Your application was not approved. Review the administrator’s note and update your application before resubmitting.',
    suspended: 'Seller access is currently suspended. Review your application status or contact marketplace support.',
    draft: 'Your seller application is saved as a draft. Complete and submit it for administrator review.',
  }[applicationStatus] || 'Submit a seller application to request approval before listing products.';
  const submittedDate = application?.submittedAt && !Number.isNaN(new Date(application.submittedAt).getTime())
    ? new Date(application.submittedAt).toLocaleDateString()
    : '';
  const applicationAction = applicationStatus === 'pending' || applicationStatus === 'under_review'
    ? 'View application status'
    : applicationStatus === 'rejected' || applicationStatus === 'suspended'
      ? 'Review and resubmit application'
      : applicationStatus === 'draft'
        ? 'Continue application'
        : 'Apply to become a seller';
  const updateFilters = (updater) => {
    setLoading(true);
    setFilters(updater);
  };

  const closeForm = useCallback(() => {
    setModalOpen(false);
    setEditingId('');
    setForm(EMPTY_FORM);
    setImageFile(null);
    setPreviewUrl('');
  }, []);

  useEffect(() => {
    if (!modalOpen) return undefined;

    const previousBodyOverflow = document.body.style.overflow;
    const previousDocumentOverflow = document.documentElement.style.overflow;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !saving) closeForm();
    };

    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousDocumentOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [modalOpen, saving, closeForm]);

  const openNewForm = () => {
    setError('');
    setNotice('');
    setEditingId('');
    setForm({ ...EMPTY_FORM, category: categoryNames[0] || '' });
    setImageFile(null);
    setPreviewUrl('');
    setModalOpen(true);
  };

  const openEditForm = (product) => {
    setError('');
    setNotice('');
    setEditingId(productId(product));
    setForm({
      name: product.name || '',
      price: String(product.price ?? ''),
      description: product.description || '',
      category: product.category || '',
      stock: String(product.stock ?? 0),
      publicationStatus: product.publicationStatus === 'draft' ? 'draft' : 'published',
      image: product.image || '',
      inventoryReason: '',
    });
    setImageFile(null);
    setPreviewUrl('');
    setModalOpen(true);
  };

  const selectImage = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!SUPPORTED_IMAGE_TYPES.includes(file.type)) {
      setError('Choose a JPG, PNG, GIF, or WEBP product image.');
      event.target.value = '';
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError('Product images must be 10 MB or smaller.');
      event.target.value = '';
      return;
    }
    setError('');
    setImageFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const submitForm = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');
    const existing = products.find((item) => productId(item) === editingId);
    const stockChanged = existing && Number(form.stock) !== Number(existing.stock);
    if (stockChanged && form.inventoryReason.trim().length < 3) {
      setError('Add a short reason when changing available stock.');
      return;
    }
    setSaving(true);
    try {
      let image = '';
      if (imageFile) {
        const upload = await sellerService.uploadProductImage(imageFile);
        image = upload.image;
      }
      const payload = {
        name: form.name.trim(),
        price: Number(form.price),
        description: form.description.trim(),
        stock: Number(form.stock),
        publicationStatus: form.publicationStatus,
      };
      if (image) payload.image = image;
      if (editingId) {
        if (form.category !== existing?.category) payload.category = form.category;
        if (stockChanged) payload.inventoryReason = form.inventoryReason.trim();
        await sellerService.updateProduct(editingId, payload);
        setNotice('Your product changes have been saved.');
      } else {
        payload.category = form.category;
        if (image) payload.image = image;
        await sellerService.createProduct(payload);
        setNotice(form.publicationStatus === 'draft'
          ? 'Your product draft has been saved.'
          : 'Your product is now published to the marketplace.');
      }
      closeForm();
      updateFilters((current) => ({ ...current, page: 1 }));
    } catch (saveError) {
      setError(saveError.message || 'Unable to save this product.');
    } finally {
      setSaving(false);
    }
  };

  const toggleAvailability = async (product) => {
    setError('');
    setNotice('');
    try {
      await sellerService.updateProduct(productId(product), {
        isActive: product.isActive === false,
      });
      setNotice(product.isActive === false ? 'Product is available again.' : 'Product marked unavailable.');
      updateFilters((current) => ({ ...current, page: current.page }));
    } catch (updateError) {
      setError(updateError.message || 'Unable to update product availability.');
    }
  };

  const removeProduct = async (product) => {
    if (!window.confirm(`Remove "${product.name}" from your products?`)) return;
    setError('');
    setNotice('');
    try {
      const result = await sellerService.deleteProduct(productId(product));
      setNotice(result.message || 'Product removed from your listings.');
      updateFilters((current) => ({ ...current, page: current.page }));
    } catch (deleteError) {
      setError(deleteError.message || 'Unable to remove this product.');
    }
  };

  return (
    <section className="seller-products">
      <style>{styles}</style>
      <header className="seller-products-header">
        <div>
          <span className="seller-products-eyebrow">YOUR STORE</span>
          <h2>My Products</h2>
          <p>Publish and manage the products buyers can discover in your marketplace.</p>
        </div>
        {isApprovedSeller && (
          <button className="seller-product-primary" type="button" onClick={openNewForm}>
            <span aria-hidden="true">+</span> Add product
          </button>
        )}
      </header>

      {applicationLoading ? (
        <div className="seller-products-state" role="status">Checking your seller application…</div>
      ) : applicationError ? (
        <div className="seller-product-notice error" role="alert">{applicationError}</div>
      ) : !isApprovedSeller ? (
        <div className="seller-products-state seller-products-approval" role="status">
          <span className={`seller-product-status ${applicationStatus || 'not-applied'}`}>{applicationStatus.replace(/_/g, ' ') || 'not applied'}</span>
          <h3>{statusHeading}</h3>
          <p>{statusMessage}</p>
          {submittedDate && <small>Submitted {submittedDate}</small>}
          {application?.reviewNote && applicationStatus === 'rejected' && <p className="seller-product-review-note">Review note: {application.reviewNote}</p>}
          <Link className="seller-product-primary" to="/seller-portal">{applicationAction}</Link>
          <Link className="seller-product-marketplace-link" to="/">Return to marketplace</Link>
        </div>
      ) : (
        <>
          {error && !modalOpen && <div className="seller-product-notice error" role="alert">{error}</div>}
          {notice && <div className="seller-product-notice success" role="status">{notice}</div>}

          <div className="seller-product-toolbar">
        <label className="seller-product-search">
          <span className="seller-product-search-icon" aria-hidden="true">⌕</span>
          <input
            aria-label="Search my products"
            placeholder="Search products..."
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
          />
        </label>
        <select
          aria-label="Filter products by category"
          value={filters.category}
          onChange={(event) => updateFilters((current) => ({ ...current, category: event.target.value, page: 1 }))}
        >
          <option value="">All categories</option>
          {categoryNames.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
        <select
          aria-label="Filter products by status"
          value={filters.status}
          onChange={(event) => updateFilters((current) => ({ ...current, status: event.target.value, page: 1 }))}
        >
          <option value="all">All statuses</option>
          <option value="published">Published</option>
          <option value="draft">Draft</option>
          <option value="unavailable">Unavailable</option>
        </select>
          </div>

          {loading ? (
        <div className="seller-products-state" role="status">Loading your products…</div>
      ) : products.length === 0 ? (
        <div className="seller-products-state seller-products-empty">
          <span className="seller-product-empty-icon" aria-hidden="true">✦</span>
          <h3>{filters.q || filters.category || filters.status !== 'all' ? 'No matching products' : 'Your store starts here'}</h3>
          <p>{filters.q || filters.category || filters.status !== 'all'
            ? 'Try another search or filter.'
            : 'Add your first product and make it available to marketplace buyers.'}</p>
          {!filters.q && !filters.category && filters.status === 'all' && (
            <button className="seller-product-primary" type="button" onClick={openNewForm}>Add your first product</button>
          )}
        </div>
      ) : (
        <>
          <div className="seller-products-table-wrap">
            <table className="seller-products-table">
              <thead>
                <tr><th>Product</th><th>Category</th><th>Price</th><th>Available stock</th><th>Status</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {products.map((product) => (
                  <tr key={productId(product)}>
                    <td>
                      <div className="seller-product-identity">
                        {product.image
                          ? <img src={imageSource(product.image)} alt="" />
                          : <span className="seller-product-thumb-placeholder" aria-hidden="true">✦</span>}
                        <span><strong>{product.name}</strong><small>{product.description || 'No description'}</small></span>
                      </div>
                    </td>
                    <td>{product.category || '—'}</td>
                    <td className="seller-product-price">KES {Number(product.price || 0).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    <td>{Number(product.stock || 0)}</td>
                    <td><span className={`seller-product-status ${productStatus(product).toLowerCase()}`}>{productStatus(product)}</span></td>
                    <td>
                      <div className="seller-product-actions">
                        <button type="button" onClick={() => openEditForm(product)} aria-label={`Edit ${product.name}`}>Edit</button>
                        <button type="button" onClick={() => toggleAvailability(product)} aria-label={`${product.isActive === false ? 'Make' : 'Mark'} ${product.name} ${product.isActive === false ? 'available' : 'unavailable'}`}>
                          {product.isActive === false ? 'Activate' : 'Unavailable'}
                        </button>
                        <button className="danger" type="button" onClick={() => removeProduct(product)} aria-label={`Delete ${product.name}`}>Delete</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pagination.pages > 1 && (
            <div className="seller-product-pagination">
              <span>{pagination.total} products</span>
              <div>
                <button type="button" disabled={pagination.page <= 1} onClick={() => updateFilters((current) => ({ ...current, page: current.page - 1 }))}>Previous</button>
                <span>Page {pagination.page} of {pagination.pages}</span>
                <button type="button" disabled={pagination.page >= pagination.pages} onClick={() => updateFilters((current) => ({ ...current, page: current.page + 1 }))}>Next</button>
              </div>
            </div>
          )}
        </>
          )}

          {modalOpen && createPortal(
        <div className="seller-product-modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !saving) closeForm();
        }}>
          <section className="seller-product-modal" role="dialog" aria-modal="true" aria-labelledby="seller-product-form-title">
            <header className="seller-product-modal-header">
              <div>
                <span className="seller-products-eyebrow">{editingId ? 'UPDATE LISTING' : 'NEW LISTING'}</span>
                <h2 id="seller-product-form-title">{editingId ? 'Edit product' : 'Add a product'}</h2>
              </div>
              <button type="button" className="seller-product-close" onClick={closeForm} disabled={saving} aria-label="Close form">×</button>
            </header>
            {error && <div className="seller-product-notice error" role="alert">{error}</div>}
            <form onSubmit={submitForm}>
              <div className="seller-product-form-grid">
                <div className="seller-product-fields">
                  <label>Product name
                    <input required minLength={2} maxLength={160} value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} />
                  </label>
                  <div className="seller-product-form-row">
                    <label>Price (KES)
                      <input type="number" required min="0.01" step="0.01" value={form.price} onChange={(event) => setForm((current) => ({ ...current, price: event.target.value }))} />
                    </label>
                    <label>Stock quantity
                      <input type="number" required min="0" step="1" value={form.stock} onChange={(event) => setForm((current) => ({ ...current, stock: event.target.value }))} />
                    </label>
                  </div>
                  <label>Description
                    <textarea required minLength={10} maxLength={5000} rows="4" value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} />
                  </label>
                  <label>Category
                    <select required value={form.category} onChange={(event) => setForm((current) => ({ ...current, category: event.target.value }))}>
                      <option value="" disabled>Select a marketplace category</option>
                      {!categoryNames.includes(form.category) && form.category && <option value={form.category}>{form.category}</option>}
                      {categoryNames.map((name) => <option key={name} value={name}>{name}</option>)}
                    </select>
                  </label>
                  <label>Product image <span className="seller-product-label-note">JPG, PNG, GIF or WEBP · max 10 MB</span>
                    <input type="file" accept="image/jpeg,image/png,image/gif,image/webp" onChange={selectImage} />
                  </label>
                  {editingId && Number(form.stock) !== Number(products.find((item) => productId(item) === editingId)?.stock) && (
                    <label>Stock change reason
                      <input required minLength={3} maxLength={500} value={form.inventoryReason} onChange={(event) => setForm((current) => ({ ...current, inventoryReason: event.target.value }))} placeholder="e.g. Restocked from supplier" />
                    </label>
                  )}
                  <label>Publication
                    <select value={form.publicationStatus} onChange={(event) => setForm((current) => ({ ...current, publicationStatus: event.target.value }))}>
                      <option value="published">Publish to marketplace</option>
                      <option value="draft">Save as draft</option>
                    </select>
                  </label>
                </div>
                <aside className="seller-product-preview" aria-label="Product preview">
                  <span className="seller-products-eyebrow">BUYER PREVIEW</span>
                  <div className="seller-product-preview-image">
                    {(previewUrl || imageSource(form.image))
                      ? <img src={previewUrl || imageSource(form.image)} alt="Product preview" />
                      : <span aria-hidden="true">✦</span>}
                  </div>
                  <span className="seller-product-preview-category">{form.category || 'Marketplace category'}</span>
                  <h3>{form.name || 'Your product name'}</h3>
                  <p>{form.description || 'Your product description will appear here.'}</p>
                  <strong>KES {Number(form.price || 0).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                  <small>{Number(form.stock || 0)} available</small>
                </aside>
              </div>
              <footer className="seller-product-form-actions">
                <button type="button" className="seller-product-secondary" onClick={closeForm} disabled={saving}>Cancel</button>
                <button type="submit" className="seller-product-primary" disabled={saving || categories.length === 0}>
                  {saving ? 'Saving…' : editingId ? 'Save changes' : form.publicationStatus === 'draft' ? 'Save draft' : 'Publish product'}
                </button>
              </footer>
              {categories.length === 0 && <p className="seller-product-category-warning">Marketplace categories are not available yet. Contact the marketplace administrator.</p>}
            </form>
          </section>
        </div>
      , document.body)}
        </>
      )}
    </section>
  );
}

const styles = `
.seller-products{min-width:0;color:#39204f}
.seller-products-header{display:flex;align-items:flex-start;justify-content:space-between;gap:18px;margin:0 0 20px}
.seller-products-eyebrow{display:block;color:#a0478a;font-size:10px;font-weight:900;letter-spacing:.16em}
.seller-products-header h2{margin:5px 0 5px;color:#39204f;font-size:26px;letter-spacing:-.04em}
.seller-products-header p{margin:0;color:#806b8e;font-size:13px}
.seller-product-primary,.seller-product-secondary{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:42px;padding:0 16px;border:1px solid #7543a5;border-radius:12px;background:linear-gradient(120deg,#7543a5,#a0478a);color:white;font:inherit;font-size:12px;font-weight:850;cursor:pointer;transition:transform .16s ease,box-shadow .16s ease}
.seller-product-primary:hover:not(:disabled){transform:translateY(-1px);box-shadow:0 8px 20px rgba(117,67,165,.23)}
.seller-product-primary:disabled,.seller-product-secondary:disabled{opacity:.55;cursor:not-allowed}
.seller-product-toolbar{display:grid;grid-template-columns:minmax(180px,1fr) minmax(150px,220px) minmax(150px,190px);gap:10px;margin-bottom:16px}
.seller-product-toolbar select,.seller-product-search,.seller-product-fields input,.seller-product-fields textarea,.seller-product-fields select{width:100%;min-height:42px;border:1px solid rgba(91,52,127,.17);border-radius:11px;background:#fff;color:#39204f;font:inherit;font-size:12px}
.seller-product-toolbar select{padding:0 12px}
.seller-product-search{display:flex;align-items:center;gap:8px;padding:0 12px}
.seller-product-search-icon{color:#a0478a;font-size:22px;line-height:1}
.seller-product-search input{width:100%;border:0;outline:0;background:transparent;color:inherit;font:inherit;font-size:12px}
.seller-products-table-wrap{overflow:auto;border:1px solid rgba(91,52,127,.12);border-radius:16px;background:white;box-shadow:0 12px 30px rgba(91,52,127,.06)}
.seller-products-table{width:100%;min-width:820px;border-collapse:collapse;text-align:left}
.seller-products-table th{padding:13px 14px;background:#fff7fc;color:#806b8e;font-size:10px;font-weight:900;letter-spacing:.08em;text-transform:uppercase}
.seller-products-table td{padding:13px 14px;border-top:1px solid rgba(91,52,127,.09);font-size:12px;vertical-align:middle}
.seller-product-identity{display:flex;align-items:center;gap:10px;max-width:280px}
.seller-product-identity img,.seller-product-thumb-placeholder{width:48px;height:48px;flex:0 0 48px;object-fit:cover;border-radius:11px;background:#f7ecfb}
.seller-product-thumb-placeholder{display:grid;place-items:center;color:#a0478a;font-size:20px}
.seller-product-identity strong,.seller-product-identity small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.seller-product-identity strong{font-size:12px}
.seller-product-identity small{max-width:210px;margin-top:3px;color:#806b8e;font-size:10px}
.seller-product-price{font-weight:850;white-space:nowrap}
.seller-product-status{display:inline-flex;padding:5px 9px;border-radius:999px;background:#f3eafb;color:#7543a5;font-size:10px;font-weight:850}
.seller-product-status.draft{background:#fff2df;color:#945b11}
.seller-product-status.unavailable{background:#fce8ef;color:#a43f67}
.seller-product-actions{display:flex;flex-wrap:wrap;gap:5px}
.seller-product-actions button,.seller-product-pagination button{min-height:30px;padding:0 9px;border:1px solid rgba(91,52,127,.17);border-radius:8px;background:#fff;color:#5b347f;font:inherit;font-size:10px;font-weight:800;cursor:pointer}
.seller-product-actions button:hover,.seller-product-pagination button:hover:not(:disabled){border-color:#a0478a;background:#fff7fc}
.seller-product-actions button.danger{color:#a43f67}
.seller-products-state{min-height:220px;display:grid;place-content:center;text-align:center;border:1px dashed rgba(91,52,127,.2);border-radius:16px;background:rgba(255,255,255,.7);color:#806b8e;font-size:13px}
.seller-products-approval{justify-items:center;gap:10px;padding:28px}
.seller-products-approval h3{margin:4px 0 0;color:#39204f;font-size:20px}
.seller-products-approval p{max-width:520px;margin:0;color:#806b8e;line-height:1.6}
.seller-products-approval small{color:#806b8e}
.seller-products-approval .seller-product-primary{margin-top:5px;text-decoration:none}
.seller-products-approval .seller-product-status.pending,.seller-products-approval .seller-product-status.under_review{background:#fff2df;color:#945b11}
.seller-products-approval .seller-product-status.rejected,.seller-products-approval .seller-product-status.suspended{background:#fce8ef;color:#a43f67}
.seller-products-approval .seller-product-status.not-applied{background:#f3eafb;color:#7543a5}
.seller-products-approval .seller-product-review-note{padding:10px 12px;border:1px solid #e9b4c7;border-radius:10px;background:#fff4f7;color:#9e355c}
.seller-product-marketplace-link{color:#7543a5;font-size:12px;font-weight:800}
.seller-products-empty{padding:28px}
.seller-products-empty h3{margin:10px 0 5px;color:#39204f}
.seller-products-empty p{max-width:390px;margin:0 auto 15px;line-height:1.55}
.seller-product-empty-icon{display:grid;place-items:center;width:48px;height:48px;margin:0 auto;border-radius:15px;background:#f5eafa;color:#a0478a;font-size:23px}
.seller-product-pagination{display:flex;justify-content:space-between;align-items:center;gap:14px;padding:15px 3px;color:#806b8e;font-size:11px}
.seller-product-pagination>div{display:flex;align-items:center;gap:10px}
.seller-product-pagination button:disabled{opacity:.5;cursor:not-allowed}
.seller-product-notice{margin:0 0 14px;padding:11px 13px;border:1px solid;border-radius:11px;font-size:12px}
.seller-product-notice.error{border-color:#e9b4c7;background:#fff4f7;color:#9e355c}
.seller-product-notice.success{border-color:#c8aedc;background:#faf5ff;color:#633987}
.seller-product-modal-backdrop{position:fixed;z-index:2000;inset:0;display:grid;place-items:center;padding:16px;background:rgba(32,16,45,.58);backdrop-filter:blur(7px)}
.seller-product-modal,.seller-product-modal *{box-sizing:border-box}
.seller-product-modal{display:flex;flex-direction:column;width:min(1040px,100%);max-height:calc(100vh - 32px);max-height:min(92dvh,900px);min-height:0;overflow:hidden;padding:23px;border:1px solid rgba(255,255,255,.7);border-radius:20px;background:#fff;box-shadow:0 26px 90px rgba(32,16,45,.3)}
.seller-product-modal-header{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:18px}
.seller-product-modal-header h2{margin:4px 0 0;color:#39204f;font-size:23px;letter-spacing:-.04em}
.seller-product-close{width:34px;height:34px;border:1px solid rgba(91,52,127,.15);border-radius:10px;background:white;color:#5b347f;font-size:24px;line-height:1;cursor:pointer}
.seller-product-modal form{min-height:0;overflow-y:auto;overscroll-behavior:contain}
.seller-product-form-grid{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,.7fr);gap:20px}
.seller-product-fields{display:grid;align-content:start;gap:13px}
.seller-product-fields label{display:grid;gap:6px;color:#5b347f;font-size:11px;font-weight:850}
.seller-product-label-note{color:#806b8e;font-size:10px;font-weight:500}
.seller-product-fields input,.seller-product-fields textarea,.seller-product-fields select{padding:10px 11px;font-size:12px}
.seller-product-fields input:focus,.seller-product-fields textarea:focus,.seller-product-fields select:focus,.seller-product-toolbar select:focus{outline:3px solid rgba(117,67,165,.2);border-color:#7543a5}
.seller-product-fields textarea{resize:vertical}
.seller-product-form-row{display:grid;grid-template-columns:1fr 1fr;gap:11px}
.seller-product-preview{align-self:start;padding:15px;border:1px solid rgba(91,52,127,.13);border-radius:15px;background:linear-gradient(150deg,#fff,#fff7fc)}
.seller-product-preview-image{height:170px;display:grid;place-items:center;overflow:hidden;margin:10px 0;border-radius:12px;background:#f5eafa;color:#a0478a;font-size:34px}
.seller-product-preview-image img{width:100%;height:100%;object-fit:cover}
.seller-product-preview-category{color:#a0478a;font-size:10px;font-weight:850;text-transform:uppercase}
.seller-product-preview h3{margin:5px 0;color:#39204f;font-size:16px}
.seller-product-preview p{display:-webkit-box;overflow:hidden;-webkit-line-clamp:3;-webkit-box-orient:vertical;min-height:45px;margin:0 0 12px;color:#806b8e;font-size:11px;line-height:1.5}
.seller-product-preview>strong,.seller-product-preview>small{display:block}
.seller-product-preview>strong{color:#7543a5;font-size:16px}
.seller-product-preview>small{margin-top:5px;color:#806b8e;font-size:10px}
.seller-product-form-actions{display:flex;justify-content:flex-end;gap:9px;margin-top:18px}
.seller-product-secondary{border-color:rgba(91,52,127,.2);background:white;color:#5b347f}
.seller-product-category-warning{margin:12px 0 0;color:#9e355c;font-size:11px}
@media(max-width:850px){.seller-product-form-grid{grid-template-columns:1fr}.seller-product-preview{display:grid;grid-template-columns:110px 1fr;column-gap:13px}.seller-product-preview .seller-products-eyebrow{grid-column:1/-1}.seller-product-preview-image{grid-row:2/7;height:110px}.seller-product-preview-category{align-self:end}.seller-product-preview h3{margin:3px 0}.seller-product-preview p{min-height:0;margin:0}.seller-product-preview>strong,.seller-product-preview>small{grid-column:2}.seller-product-preview>small{margin:2px 0 0}}
@media(max-width:620px){.seller-products-header{align-items:flex-start;flex-direction:column}.seller-products-header h2{font-size:23px}.seller-product-toolbar{grid-template-columns:1fr 1fr}.seller-product-search{grid-column:1/-1}.seller-product-modal-backdrop{padding:10px}.seller-product-modal{max-height:calc(100vh - 20px);max-height:calc(100dvh - 20px);padding:17px;border-radius:18px}.seller-product-modal-header{margin-bottom:14px}.seller-product-preview{grid-template-columns:82px minmax(0,1fr);padding:11px}.seller-product-preview-image{height:82px}.seller-product-form-row{grid-template-columns:1fr 1fr}.seller-product-pagination{align-items:flex-start;flex-direction:column}.seller-product-pagination>div{width:100%;justify-content:space-between}}
@media(prefers-reduced-motion:reduce){.seller-product-primary{transition:none}}
`;
