import { useCallback, useEffect, useState } from 'react';
import { Download, History, Package, Pencil, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { BACKEND_URL, secureFetch } from '../../Auth/authApi';

const emptyDraft = {
  name: '',
  listingType: 'goods',
  description: '',
  price: '',
  discountPrice: '',
  brand: '',
  sku: '',
  tags: '',
  sizes: '',
  colors: '',
  variants: [],
  stock: '',
  inventoryReason: '',
  category: '',
  image: '',
  isActive: true,
  featured: false,
  publicationStatus: 'published',
  visibility: 'public',
};

const money = (value) => `KES ${Number(value || 0).toLocaleString('en-KE', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})}`;

async function readResponse(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || 'The catalog request failed.');
  }
  return data;
}

export default function ProductCatalog() {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [categoryDraft, setCategoryDraft] = useState({ name: '', image: '' });
  const [draft, setDraft] = useState(emptyDraft);
  const [search, setSearch] = useState('');
  const [inventoryFilter, setInventoryFilter] = useState('all');
  const [inventoryCategory, setInventoryCategory] = useState('all');
  const [inventoryPage, setInventoryPage] = useState(1);
  const [inventoryPages, setInventoryPages] = useState(1);
  const [inventoryTotal, setInventoryTotal] = useState(0);
  const [editingId, setEditingId] = useState('');
  const [historyProductId, setHistoryProductId] = useState('');
  const [selectedProducts, setSelectedProducts] = useState({});
  const [bulkAction, setBulkAction] = useState('price');
  const [bulkPriceMode, setBulkPriceMode] = useState('set');
  const [bulkValue, setBulkValue] = useState('');
  const [bulkCategory, setBulkCategory] = useState('');
  const [bulkStockValues, setBulkStockValues] = useState({});
  const [bulkReason, setBulkReason] = useState('');
  const [databaseCapability, setDatabaseCapability] = useState(null);
  const [databaseCapabilityError, setDatabaseCapabilityError] = useState('');
  const [adjustmentProductId, setAdjustmentProductId] = useState('');
  const [adjustmentVariantId, setAdjustmentVariantId] = useState('');
  const [adjustmentAction, setAdjustmentAction] = useState('add');
  const [adjustmentQuantity, setAdjustmentQuantity] = useState('');
  const [adjustmentReason, setAdjustmentReason] = useState('');
  const [movements, setMovements] = useState([]);
  const [movementPage, setMovementPage] = useState(1);
  const [movementPages, setMovementPages] = useState(1);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadProducts = useCallback(async () => {
    setError('');
    try {
      const params = new URLSearchParams({
        page: String(inventoryPage),
        limit: '50',
        status: inventoryFilter,
      });
      if (search.trim()) params.set('search', search.trim());
      if (inventoryCategory !== 'all') params.set('category', inventoryCategory);
      const response = await secureFetch(`/api/admin/inventory?${params}`);
      const data = await readResponse(response);
      const loadedProducts = Array.isArray(data.data) ? data.data : [];
      setProducts(loadedProducts);
      setSelectedProducts((current) => {
        const next = { ...current };
        loadedProducts.forEach((product) => {
          const id = String(product._id || product.id);
          if (next[id]) next[id] = product;
        });
        return next;
      });
      setInventoryTotal(Number(data.pagination?.total || 0));
      setInventoryPages(Math.max(1, Number(data.pagination?.pages || 1)));
    } catch (loadError) {
      setError(loadError.message || 'Unable to load the catalog.');
    } finally {
      setLoading(false);
    }
  }, [inventoryCategory, inventoryFilter, inventoryPage, search]);

  const loadCategories = useCallback(async () => {
    try {
      const data = await readResponse(await secureFetch('/api/auth/admin/categories'));
      setCategories(Array.isArray(data.categories) ? data.categories : []);
    } catch (loadError) {
      setError(loadError.message || 'Unable to load categories.');
    }
  }, []);

  const loadDatabaseCapability = useCallback(async () => {
    setDatabaseCapabilityError('');
    try {
      const data = await readResponse(await secureFetch('/api/admin/database/capabilities'));
      setDatabaseCapability(data.data || null);
    } catch (loadError) {
      setDatabaseCapability(null);
      setDatabaseCapabilityError(loadError.message || 'Unable to determine database transaction support.');
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(loadProducts, search.trim() ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [loadProducts, search]);

  useEffect(() => {
    const timer = window.setTimeout(loadCategories, 0);
    return () => window.clearTimeout(timer);
  }, [loadCategories]);

  useEffect(() => {
    const timer = window.setTimeout(loadDatabaseCapability, 0);
    return () => window.clearTimeout(timer);
  }, [loadDatabaseCapability]);

  const resetForm = () => {
    setDraft(emptyDraft);
    setEditingId('');
  };

  const saveListing = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');

    const payload = {
      ...draft,
      price: Number(draft.price),
      discountPrice: draft.discountPrice === '' ? null : Number(draft.discountPrice),
      tags: draft.tags.split(',').map((item) => item.trim()).filter(Boolean),
      sizes: draft.sizes.split(',').map((item) => item.trim()).filter(Boolean),
      colors: draft.colors.split(',').map((item) => item.trim()).filter(Boolean),
      variants: draft.variants.map((variant) => ({
        ...(variant._id ? { _id: variant._id } : {}),
        name: variant.name.trim(),
        size: variant.size.trim(),
        color: variant.color.trim(),
        sku: variant.sku.trim(),
        stock: Number(variant.stock),
      })),
      stock: draft.variants.length
        ? draft.variants.reduce((total, variant) => total + Number(variant.stock || 0), 0)
        : Number(draft.stock),
      inventoryReason: draft.inventoryReason.trim(),
    };

    try {
      const response = await secureFetch(
        editingId ? `/api/products/${editingId}` : '/api/products',
        {
          method: editingId ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
      );
      await readResponse(response);
      const savedId = editingId;
      resetForm();
      await Promise.all([loadProducts(), loadCategories()]);
      setNotice(savedId
        ? 'Listing updated.'
        : payload.publicationStatus === 'draft'
          ? 'Draft saved.'
          : 'Listing published.');
    } catch (saveError) {
      setError(saveError.message || 'Unable to save this listing.');
    } finally {
      setBusy(false);
    }
  };

  const editListing = (product) => {
    setDraft({
      name: product.name || '',
      listingType: product.listingType || 'goods',
      description: product.description || '',
      price: String(product.price ?? ''),
      discountPrice: product.discountPrice == null ? '' : String(product.discountPrice),
      brand: product.brand || '',
      sku: product.sku || '',
      tags: (product.tags || []).join(', '),
      sizes: (product.sizes || []).join(', '),
      colors: (product.colors || []).join(', '),
      variants: (product.variants || []).map((variant) => ({
        _id: variant._id,
        name: variant.name || '',
        size: variant.size || '',
        color: variant.color || '',
        sku: variant.sku || '',
        stock: String(variant.stock ?? 0),
      })),
      stock: String(product.stock ?? 0),
      inventoryReason: '',
      category: product.category || '',
      image: product.image || '',
      isActive: product.isActive !== false,
      featured: Boolean(product.featured),
      publicationStatus: product.publicationStatus || 'published',
      visibility: product.visibility || 'public',
    });
    setEditingId(String(product._id || product.id));
    setError('');
    setNotice('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const uploadImage = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const body = new FormData();
      body.append('image', file);
      const data = await readResponse(await secureFetch('/api/admin/products/image', {
        method: 'POST',
        body,
      }));
      setDraft((current) => ({
        ...current,
        image: `${BACKEND_URL}${data.image}`,
      }));
      setNotice('Product image uploaded.');
    } catch (uploadError) {
      setError(uploadError.message || 'Unable to upload product image.');
    } finally {
      event.target.value = '';
      setBusy(false);
    }
  };

  const visibleProducts = products;
  const selectedProductIds = Object.keys(selectedProducts);

  const updateProductSelection = (product, selected) => {
    const id = String(product._id || product.id);
    if (selected && !selectedProducts[id] && selectedProductIds.length >= 50) {
      setError('Select no more than 50 listings per bulk operation.');
      return;
    }
    setSelectedProducts((current) => {
      if (selected) return { ...current, [id]: product };
      const next = { ...current };
      delete next[id];
      return next;
    });
    setBulkStockValues((current) => {
      const next = { ...current };
      if (!selected) {
        Object.keys(next).forEach((key) => {
          if (key.startsWith(`${id}:`)) delete next[key];
        });
        return next;
      }
      if (product.variants?.length) {
        product.variants.forEach((variant) => {
          const key = `${id}:${variant._id}`;
          if (next[key] === undefined) next[key] = String(variant.stock ?? 0);
        });
      } else {
        const key = `${id}:product`;
        if (next[key] === undefined) next[key] = String(product.stock ?? 0);
      }
      return next;
    });
  };

  const updatePageSelection = (selected) => {
    if (selected) {
      const newSelections = visibleProducts.filter((product) =>
        !selectedProducts[String(product._id || product.id)]);
      if (selectedProductIds.length + newSelections.length > 50) {
        setError('Select no more than 50 listings per bulk operation.');
        return;
      }
    }
    visibleProducts.forEach((product) => updateProductSelection(product, selected));
  };

  const applyBulkAction = async (event) => {
    event.preventDefault();
    if (!selectedProductIds.length) return;
    if (bulkAction === 'delete' && !window.confirm(
      `Delete ${selectedProductIds.length} selected listing(s)? Listings with orders or inventory history will be archived instead.`,
    )) return;

    const body = { action: bulkAction, productIds: selectedProductIds };
    if (bulkAction === 'price') {
      body.mode = bulkPriceMode;
      body.value = Number(bulkValue);
    } else if (bulkAction === 'stock') {
      body.reason = bulkReason.trim();
      body.updates = selectedProductIds.map((productId) => {
        const product = selectedProducts[productId];
        return product.variants?.length
          ? {
            productId,
            variants: product.variants.map((variant) => ({
              variantId: variant._id,
              stock: Number(bulkStockValues[`${productId}:${variant._id}`]),
            })),
          }
          : { productId, stock: Number(bulkStockValues[`${productId}:product`]) };
      });
    } else if (bulkAction === 'category') {
      body.category = bulkCategory.trim();
    } else if (bulkAction === 'delete') {
      body.confirm = true;
    }

    setBusy(true);
    setError('');
    setNotice('');
    try {
      const data = await readResponse(await secureFetch('/api/admin/products/bulk', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }));
      if (editingId && selectedProductIds.includes(editingId)) resetForm();
      setSelectedProducts({});
      setBulkStockValues({});
      setBulkReason('');
      await Promise.all([loadProducts(), loadCategories()]);
      setNotice(data.message || `Bulk ${bulkAction} completed.`);
    } catch (bulkError) {
      setError(bulkError.message || 'Unable to apply bulk product changes.');
    } finally {
      setBusy(false);
    }
  };

  const loadMovements = async (productId, page = 1, append = false) => {
    setHistoryLoading(true);
    setHistoryError('');
    try {
      const params = new URLSearchParams({ productId, page: String(page), limit: '50' });
      const data = await readResponse(await secureFetch(`/api/admin/inventory/movements?${params}`));
      setMovements((previous) => append ? [...previous, ...(data.data || [])] : data.data || []);
      setMovementPage(data.pagination?.page || page);
      setMovementPages(data.pagination?.pages || 1);
      setHistoryProductId(productId);
    } catch (loadError) {
      setHistoryError(loadError.message || 'Unable to load inventory history.');
    } finally {
      setHistoryLoading(false);
    }
  };

  const downloadInventoryReport = async () => {
    setError('');
    try {
      const response = await secureFetch('/api/admin/inventory/report.csv');
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.message || 'Unable to download the inventory report.');
      }
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'huduma-inventory.csv';
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (downloadError) {
      setError(downloadError.message || 'Unable to download the inventory report.');
    }
  };

  const updateVariant = (index, key, value) => {
    setDraft((current) => ({
      ...current,
      variants: current.variants.map((variant, variantIndex) =>
        variantIndex === index ? { ...variant, [key]: value } : variant
      ),
    }));
  };

  const addVariant = () => {
    setDraft((current) => ({
      ...current,
      variants: [...current.variants, { name: '', size: '', color: '', sku: '', stock: '0' }],
    }));
  };

  const removeVariant = (index) => {
    setDraft((current) => ({
      ...current,
      variants: current.variants.filter((_, variantIndex) => variantIndex !== index),
    }));
  };

  const deleteListing = async (product) => {
    const id = String(product._id || product.id);
    if (!window.confirm(`Remove "${product.name}" from the catalog?`)) return;

    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await secureFetch(`/api/products/${id}`, { method: 'DELETE' });
      await readResponse(response);
      if (editingId === id) resetForm();
      await Promise.all([loadProducts(), loadCategories()]);
      setNotice('Listing removed.');
    } catch (deleteError) {
      setError(deleteError.message || 'Unable to remove this listing.');
    } finally {
      setBusy(false);
    }
  };

  const updateProductFlags = async (product, changes) => {
    const id = String(product._id || product.id);
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await secureFetch(`/api/products/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: product.name,
          listingType: product.listingType || 'goods',
          description: product.description || '',
          price: Number(product.price),
          stock: Number(product.stock || 0),
          category: product.category || '',
          image: product.image || '',
          ...changes,
        }),
      });
      await readResponse(response);
      await loadProducts();
      setNotice(changes.isActive === false ? 'Listing deactivated.' : changes.isActive === true ? 'Listing activated.' : 'Featured setting updated.');
    } catch (updateError) {
      setError(updateError.message || 'Unable to update listing.');
    } finally {
      setBusy(false);
    }
  };

  const submitInventoryAdjustment = async (event) => {
    event.preventDefault();
    const quantity = Number(adjustmentQuantity);
    const reason = adjustmentReason.trim();
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1000000 ||
      reason.length < 3 || reason.length > 500) {
      setError('Enter a whole-number quantity and a reason between 3 and 500 characters.');
      return;
    }

    setBusy(true);
    setError('');
    setNotice('');
    try {
      const product = products.find((item) => String(item._id || item.id) === adjustmentProductId);
      if (!product) throw new Error('Refresh the catalog and choose a listing again.');
      const response = await secureFetch(`/api/products/${adjustmentProductId}/inventory/movements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(adjustmentVariantId ? { variantId: adjustmentVariantId } : {}),
          quantityChange: adjustmentAction === 'add' ? quantity : -quantity,
          type: adjustmentAction === 'add' ? 'restock' : 'reduction',
          reason,
        }),
      });
      await readResponse(response);
      setAdjustmentProductId('');
      setAdjustmentQuantity('');
      setAdjustmentReason('');
      await loadProducts();
      if (historyProductId === adjustmentProductId) {
        await loadMovements(adjustmentProductId);
      }
      setNotice(`Inventory ${adjustmentAction === 'add' ? 'restocked' : 'reduced'} for ${product.name}.`);
    } catch (adjustmentError) {
      setError(adjustmentError.message || 'Unable to record the inventory adjustment.');
    } finally {
      setBusy(false);
    }
  };

  const createCategory = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await readResponse(await secureFetch('/api/auth/admin/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(categoryDraft),
      }));
      setCategoryDraft({ name: '', image: '' });
      await loadCategories();
      setNotice('Category created.');
    } catch (categoryError) {
      setError(categoryError.message || 'Unable to create category.');
    } finally {
      setBusy(false);
    }
  };

  const updateCategory = async (category, changes) => {
    setError('');
    setNotice('');
    try {
      await readResponse(await secureFetch(`/api/auth/admin/categories/${category._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(changes),
      }));
      await loadCategories();
      setNotice(changes.visible === false ? 'Category hidden.' : 'Category updated.');
    } catch (categoryError) {
      setError(categoryError.message || 'Unable to update category.');
    }
  };

  const deleteCategory = async (category) => {
    if (!window.confirm(`Delete category "${category.name}"?`)) return;
    setError('');
    setNotice('');
    try {
      await readResponse(await secureFetch(`/api/auth/admin/categories/${category._id}`, { method: 'DELETE' }));
      await loadCategories();
      setNotice('Category deleted.');
    } catch (categoryError) {
      setError(categoryError.message || 'Unable to delete category.');
    }
  };

  return (
    <section className="panel catalog-panel">
      <header className="catalog-heading">
        <div>
          <h2>Goods & services catalog</h2>
          <p>Only administrators can publish or update marketplace listings.</p>
        </div>
        <button className="secondary" type="button" onClick={loadProducts} disabled={loading || busy}>
          <RefreshCw size={15} /> Refresh
        </button>
      </header>

      {error && <div className="catalog-message error" role="alert">{error}</div>}
      {notice && <div className="catalog-message success" role="status">{notice}</div>}
      {databaseCapability && (
        <div className={`catalog-message ${databaseCapability.supportsTransactions ? 'success' : 'error'}`} role="status">
          Database: {databaseCapability.deployment} · {databaseCapability.message}
        </div>
      )}
      {databaseCapabilityError && (
        <div className="catalog-message error" role="alert">{databaseCapabilityError}</div>
      )}

      <form className="catalog-form" onSubmit={saveListing}>
        <h3>{editingId ? 'Edit listing' : draft.publicationStatus === 'draft' ? 'Save a draft' : 'Publish a listing'}</h3>
        <div className="catalog-fields">
          <label>
            Listing name
            <input
              required
              maxLength={120}
              value={draft.name}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
            />
          </label>
          <label>
            Type
            <select
              value={draft.listingType}
              onChange={(event) => setDraft({ ...draft, listingType: event.target.value })}
            >
              <option value="goods">Goods</option>
              <option value="service">Service</option>
            </select>
          </label>
          <label>
            Price (KES)
            <input
              required
              type="number"
              min="0.01"
              step="0.01"
              value={draft.price}
              onChange={(event) => setDraft({ ...draft, price: event.target.value })}
            />
          </label>
          <label>
            Discounted price (KES)
            <input
              type="number"
              min="0.01"
              step="0.01"
              placeholder="Optional"
              value={draft.discountPrice}
              onChange={(event) => setDraft({ ...draft, discountPrice: event.target.value })}
            />
          </label>
          <label>
            {draft.listingType === 'service' ? 'Available bookings' : 'Available quantity'}
            <input
              required
              type="number"
              min="0"
              max="1000000"
              step="1"
              value={draft.variants.length
                ? draft.variants.reduce((total, variant) => total + Number(variant.stock || 0), 0)
                : draft.stock}
              disabled={draft.variants.length > 0}
              onChange={(event) => setDraft({ ...draft, stock: event.target.value })}
            />
          </label>
          <label>
            Category
            <input
              list="marketplace-categories"
              maxLength={80}
              placeholder="e.g. Home, beauty, electronics"
              value={draft.category}
              onChange={(event) => setDraft({ ...draft, category: event.target.value })}
            />
            <datalist id="marketplace-categories">
              {categories.filter((category) => category.visible).map((category) => <option value={category.name} key={category._id} />)}
            </datalist>
          </label>
          <label>
            Brand
            <input
              maxLength={100}
              value={draft.brand}
              onChange={(event) => setDraft({ ...draft, brand: event.target.value })}
            />
          </label>
          <label>
            SKU
            <input
              maxLength={80}
              value={draft.sku}
              onChange={(event) => setDraft({ ...draft, sku: event.target.value })}
            />
          </label>
          <label>
            Tags (comma-separated)
            <input
              placeholder="e.g. handmade, seasonal"
              value={draft.tags}
              onChange={(event) => setDraft({ ...draft, tags: event.target.value })}
            />
          </label>
          <label>
            Sizes (comma-separated)
            <input
              placeholder="e.g. S, M, L"
              value={draft.sizes}
              onChange={(event) => setDraft({ ...draft, sizes: event.target.value })}
            />
          </label>
          <label>
            Colors (comma-separated)
            <input
              placeholder="e.g. Black, Blue"
              value={draft.colors}
              onChange={(event) => setDraft({ ...draft, colors: event.target.value })}
            />
          </label>
          <div className="catalog-description" style={{ display: 'grid', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <strong>Variant inventory</strong>
              <button className="secondary" type="button" onClick={addVariant} disabled={busy}>
                <Plus size={14} /> Add variant
              </button>
            </div>
            {draft.variants.length === 0 ? (
              <p className="catalog-empty">No variants. The listing uses its main stock quantity.</p>
            ) : draft.variants.map((variant, index) => (
              <div
                key={variant._id || `new-${index}`}
                style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(115px, 1fr))', gap: 8, alignItems: 'end' }}
              >
                <label>
                  Variant name
                  <input required maxLength={120} value={variant.name} onChange={(event) => updateVariant(index, 'name', event.target.value)} />
                </label>
                <label>
                  Size
                  <input maxLength={80} value={variant.size} onChange={(event) => updateVariant(index, 'size', event.target.value)} />
                </label>
                <label>
                  Color
                  <input maxLength={80} value={variant.color} onChange={(event) => updateVariant(index, 'color', event.target.value)} />
                </label>
                <label>
                  Variant SKU
                  <input required maxLength={80} value={variant.sku} onChange={(event) => updateVariant(index, 'sku', event.target.value)} />
                </label>
                <label>
                  Stock
                  <input required type="number" min="0" max="1000000" step="1" value={variant.stock} onChange={(event) => updateVariant(index, 'stock', event.target.value)} />
                </label>
                <button className="danger" type="button" onClick={() => removeVariant(index)} disabled={busy} aria-label={`Remove ${variant.name || 'variant'}`}>
                  <Trash2 size={14} /> Remove
                </button>
              </div>
            ))}
          </div>
          {editingId && (
            <label className="catalog-description">
              Inventory adjustment reason
              <input
                maxLength={500}
                placeholder="Required when changing stock"
                value={draft.inventoryReason}
                onChange={(event) => setDraft({ ...draft, inventoryReason: event.target.value })}
              />
            </label>
          )}
          <label>
            Image URL
            <input
              type="url"
              value={draft.image}
              onChange={(event) => setDraft({ ...draft, image: event.target.value })}
            />
          </label>
          <label>
            Upload product image
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={uploadImage}
              disabled={busy}
            />
          </label>
          <label>
            Publication
            <select value={draft.publicationStatus} onChange={(event) => setDraft({ ...draft, publicationStatus: event.target.value })}>
              <option value="published">Published</option>
              <option value="draft">Draft</option>
            </select>
          </label>
          <label>
            Visibility
            <select value={draft.visibility} onChange={(event) => setDraft({ ...draft, visibility: event.target.value })}>
              <option value="public">Public</option>
              <option value="hidden">Hidden</option>
            </select>
          </label>
          <label className="catalog-description">
            Description
            <textarea
              required
              maxLength={5000}
              rows={4}
              value={draft.description}
              onChange={(event) => setDraft({ ...draft, description: event.target.value })}
            />
          </label>
          <label className="catalog-check"><input type="checkbox" checked={draft.isActive} onChange={(event) => setDraft({ ...draft, isActive: event.target.checked })} /> Active in marketplace</label>
          <label className="catalog-check"><input type="checkbox" checked={draft.featured} onChange={(event) => setDraft({ ...draft, featured: event.target.checked })} /> Featured listing</label>
        </div>
        <div className="catalog-form-actions">
          <button className="primary" type="submit" disabled={busy}>
            {editingId ? <Pencil size={15} /> : <Plus size={15} />}
            {busy ? 'Saving…' : editingId ? 'Save changes' : draft.publicationStatus === 'draft' ? 'Save draft' : 'Publish listing'}
          </button>
          {editingId && (
            <button className="secondary" type="button" onClick={resetForm} disabled={busy}>
              <X size={15} /> Cancel
            </button>
          )}
        </div>
      </form>

      <div className="catalog-list">
        <div className="catalog-list-heading">
          <h3>Inventory & listings <span>{inventoryTotal}</span></h3>
          <input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setInventoryPage(1);
            }}
            placeholder="Search product, category or variant SKU"
            aria-label="Search inventory listings"
          />
          <select value={inventoryCategory} onChange={(event) => {
            setInventoryCategory(event.target.value);
            setInventoryPage(1);
          }} aria-label="Filter inventory category">
            <option value="all">All categories</option>
            {categories.map((category) => <option value={category.name} key={category._id}>{category.name}</option>)}
          </select>
          <select value={inventoryFilter} onChange={(event) => {
            setInventoryFilter(event.target.value);
            setInventoryPage(1);
          }} aria-label="Filter inventory status">
            <option value="all">All stock</option>
            <option value="low-stock">Low stock (1–5)</option>
            <option value="out-of-stock">Out of stock</option>
            <option value="available">Available (&gt;5)</option>
          </select>
          <button className="secondary" type="button" onClick={downloadInventoryReport}>
            <Download size={14} /> Export inventory
          </button>
        </div>
        <div className="catalog-selection-bar">
          <label>
            <input
              type="checkbox"
              checked={visibleProducts.length > 0 && visibleProducts.every((product) =>
                selectedProducts[String(product._id || product.id)])}
              onChange={(event) => updatePageSelection(event.target.checked)}
              disabled={loading || busy || !visibleProducts.length}
            />
            Select this page
          </label>
          <span role="status" aria-live="polite">
            {selectedProductIds.length} selected{inventoryTotal ? ` · ${inventoryTotal} matching listings` : ''}
          </span>
          {selectedProductIds.length > 0 && (
            <button
              className="secondary"
              type="button"
              onClick={() => {
                setSelectedProducts({});
                setBulkStockValues({});
              }}
              disabled={busy}
            >
              Clear selection
            </button>
          )}
        </div>
        {selectedProductIds.length > 0 && (
          <form className="catalog-bulk-form" onSubmit={applyBulkAction}>
            <div className="catalog-bulk-heading">
              <div>
                <h4>Bulk manage {selectedProductIds.length} listing(s)</h4>
                <p>Changes apply to every selected listing in one database transaction.</p>
              </div>
              <label>
                Operation
                <select value={bulkAction} onChange={(event) => setBulkAction(event.target.value)} disabled={busy}>
                  <option value="price">Edit prices</option>
                  <option value="stock">Set inventory</option>
                  <option value="category">Change category</option>
                  <option value="publish">Publish</option>
                  <option value="unpublish">Unpublish</option>
                  <option value="activate">Activate</option>
                  <option value="deactivate">Deactivate</option>
                  <option value="delete">Delete</option>
                </select>
              </label>
            </div>

            {bulkAction === 'price' && (
              <div className="catalog-bulk-fields">
                <label>
                  Price operation
                  <select value={bulkPriceMode} onChange={(event) => setBulkPriceMode(event.target.value)} disabled={busy}>
                    <option value="set">Set one price for all selected listings</option>
                    <option value="percent">Adjust each price by percentage</option>
                  </select>
                </label>
                <label>
                  {bulkPriceMode === 'set' ? 'New price (KES)' : 'Price change (%)'}
                  <input
                    required
                    type="number"
                    min={bulkPriceMode === 'set' ? '0.01' : '-99.99'}
                    max={bulkPriceMode === 'set' ? '1000000000' : '1000'}
                    step="0.01"
                    value={bulkValue}
                    onChange={(event) => setBulkValue(event.target.value)}
                    disabled={busy}
                  />
                </label>
              </div>
            )}

            {bulkAction === 'category' && (
              <label className="catalog-bulk-single-field">
                New category
                <input
                  required
                  list="bulk-product-categories"
                  maxLength={80}
                  value={bulkCategory}
                  onChange={(event) => setBulkCategory(event.target.value)}
                  disabled={busy}
                />
                <datalist id="bulk-product-categories">
                  {categories.map((category) => <option value={category.name} key={category._id} />)}
                </datalist>
              </label>
            )}

            {bulkAction === 'stock' && (
              <>
                <div className="catalog-bulk-stock-list">
                  {selectedProductIds.map((productId) => {
                    const product = selectedProducts[productId];
                    return (
                      <fieldset key={productId}>
                        <legend>{product.name}</legend>
                        {product.variants?.length ? product.variants.map((variant) => {
                          const key = `${productId}:${variant._id}`;
                          return (
                            <label key={variant._id}>
                              {variant.name} · {variant.sku}
                              <input
                                required
                                type="number"
                                min="0"
                                max="1000000"
                                step="1"
                                value={bulkStockValues[key] ?? ''}
                                onChange={(event) => setBulkStockValues((current) => ({
                                  ...current,
                                  [key]: event.target.value,
                                }))}
                                disabled={busy}
                              />
                            </label>
                          );
                        }) : (
                          <label>
                            Product stock
                            <input
                              required
                              type="number"
                              min="0"
                              max="1000000"
                              step="1"
                              value={bulkStockValues[`${productId}:product`] ?? ''}
                              onChange={(event) => setBulkStockValues((current) => ({
                                ...current,
                                [`${productId}:product`]: event.target.value,
                              }))}
                              disabled={busy}
                            />
                          </label>
                        )}
                      </fieldset>
                    );
                  })}
                </div>
                <label className="catalog-bulk-single-field">
                  Inventory change reason
                  <input
                    required
                    minLength={3}
                    maxLength={500}
                    value={bulkReason}
                    onChange={(event) => setBulkReason(event.target.value)}
                    disabled={busy}
                  />
                </label>
              </>
            )}

            {['publish', 'unpublish', 'activate', 'deactivate', 'delete'].includes(bulkAction) && (
              <p className="catalog-bulk-description">
                {bulkAction === 'delete'
                  ? 'Listings with order or inventory history will be archived instead of permanently deleted.'
                  : `This will ${bulkAction} all ${selectedProductIds.length} selected listing(s).`}
              </p>
            )}
            <button className={bulkAction === 'delete' ? 'danger' : 'primary'} type="submit" disabled={busy}>
              {busy ? 'Applying…' : bulkAction === 'delete' ? 'Confirm bulk deletion' : `Apply to ${selectedProductIds.length} listing(s)`}
            </button>
          </form>
        )}
        {loading ? (
          <p className="catalog-empty" role="status">Loading catalog…</p>
        ) : visibleProducts.length ? (
          visibleProducts.map((product) => {
            const id = String(product._id || product.id);
            return (
              <article className="catalog-item" key={id}>
                <label className="catalog-item-select" aria-label={`Select ${product.name}`}>
                  <input
                    type="checkbox"
                    checked={Boolean(selectedProducts[id])}
                    onChange={(event) => updateProductSelection(product, event.target.checked)}
                    disabled={busy}
                  />
                </label>
                <div className="catalog-item-icon"><Package size={18} /></div>
                <div className="catalog-item-copy">
                  <strong>{product.name}</strong>
                  <span>{product.listingType === 'service' ? 'Service' : 'Goods'} · {money(product.discountPrice || product.price)}{product.discountPrice ? ` (was ${money(product.price)})` : ''} · {product.stock} available</span>
                  {product.variants?.length > 0 && (
                    <span>{product.variants.map((variant) => `${variant.name}: ${variant.stock} (${variant.sku})`).join(' · ')}</span>
                  )}
                  <span>{product.publicationStatus || 'published'} · {product.visibility || 'public'} · {product.isActive === false ? 'Inactive' : 'Active'}{product.featured ? ' · Featured' : ''}</span>
                  <p>{product.description || 'No description provided.'}</p>
                </div>
                <div className="catalog-item-actions">
                  <button className="secondary" type="button" onClick={() => editListing(product)} disabled={busy}>
                    <Pencil size={14} /> Edit
                  </button>
                  <button className="danger" type="button" onClick={() => deleteListing(product)} disabled={busy}>
                    <Trash2 size={14} /> Remove
                  </button>
                  <button className="secondary" type="button" onClick={() => updateProductFlags(product, { isActive: product.isActive === false })} disabled={busy}>
                    {product.isActive === false ? 'Activate' : 'Deactivate'}
                  </button>
                  <button className="secondary" type="button" onClick={() => updateProductFlags(product, { featured: !product.featured })} disabled={busy}>
                    {product.featured ? 'Unfeature' : 'Feature'}
                  </button>
                  <button
                    className="secondary"
                    type="button"
                    onClick={() => historyProductId === id
                      ? setHistoryProductId('')
                      : void loadMovements(id)}
                    disabled={historyLoading}
                  >
                    <History size={14} /> {historyProductId === id ? 'Hide history' : 'Stock history'}
                  </button>
                  <button
                    className="secondary"
                    type="button"
                    onClick={() => {
                      setAdjustmentProductId(id);
                      setAdjustmentVariantId(product.variants?.[0]?._id || '');
                      setAdjustmentQuantity('');
                      setAdjustmentReason('');
                    }}
                    disabled={busy}
                  >
                    <Package size={14} /> Adjust stock
                  </button>
                </div>
              </article>
            );
          })
        ) : error ? null : (
          <p className="catalog-empty">{inventoryTotal ? 'No listings match these filters.' : 'No listings yet. Use the form above to publish the first one.'}</p>
        )}
        {inventoryPages > 1 && (
          <nav className="catalog-pagination" aria-label="Inventory pages">
            <button type="button" className="secondary" onClick={() => setInventoryPage((page) => Math.max(1, page - 1))} disabled={loading || inventoryPage <= 1}>Previous</button>
            <span>Page {inventoryPage} of {inventoryPages}</span>
            <button type="button" className="secondary" onClick={() => setInventoryPage((page) => Math.min(inventoryPages, page + 1))} disabled={loading || inventoryPage >= inventoryPages}>Next</button>
          </nav>
        )}
        {adjustmentProductId && (() => {
          const product = products.find((item) => String(item._id || item.id) === adjustmentProductId);
          if (!product) return null;
          return (
            <form className="catalog-adjustment" onSubmit={submitInventoryAdjustment}>
              <h4>Adjust inventory · {product.name}</h4>
              {product.variants?.length > 0 && (
                <label>
                  Variant
                  <select value={adjustmentVariantId} onChange={(event) => setAdjustmentVariantId(event.target.value)} required>
                    <option value="">Choose a variant</option>
                    {product.variants.map((variant) => <option key={variant._id} value={variant._id}>{variant.name} · {variant.stock} available</option>)}
                  </select>
                </label>
              )}
              <label>
                Stock action
                <select value={adjustmentAction} onChange={(event) => setAdjustmentAction(event.target.value)}>
                  <option value="add">Add stock</option>
                  <option value="reduce">Reduce stock</option>
                </select>
              </label>
              <label>
                Quantity
                <input required type="number" min="1" max="1000000" step="1" value={adjustmentQuantity} onChange={(event) => setAdjustmentQuantity(event.target.value)} />
              </label>
              <label>
                Reason
                <input required minLength={3} maxLength={500} value={adjustmentReason} onChange={(event) => setAdjustmentReason(event.target.value)} />
              </label>
              <div className="catalog-form-actions">
                <button className="primary" type="submit" disabled={busy}>{busy ? 'Recording…' : 'Record stock change'}</button>
                <button className="secondary" type="button" onClick={() => setAdjustmentProductId('')} disabled={busy}>Cancel</button>
              </div>
            </form>
          );
        })()}
        {historyProductId && (
          <section className="catalog-history" aria-label="Inventory movement history">
            <h4>Stock movement history</h4>
            {historyError && <div className="catalog-message error" role="alert">{historyError}</div>}
            {historyLoading ? (
              <p className="catalog-empty" role="status">Loading inventory history…</p>
            ) : movements.length ? (
              <>
                <div className="catalog-history-table">
                  {movements.map((movement) => (
                    <article key={movement._id}>
                      <strong>{movement.type} · {movement.variantName || movement.sku || 'Main stock'}</strong>
                      <span>{new Date(movement.createdAt).toLocaleString()} · {movement.performedBy?.name || movement.performedBy?.email || 'System'}</span>
                      <span>{movement.quantityChange > 0 ? '+' : ''}{movement.quantityChange} · {movement.stockBefore} → {movement.stockAfter}</span>
                      <p>{movement.reason}</p>
                    </article>
                  ))}
                </div>
                {movementPage < movementPages && (
                  <button className="secondary" type="button" onClick={() => void loadMovements(historyProductId, movementPage + 1, true)} disabled={historyLoading}>
                    Load more history
                  </button>
                )}
              </>
            ) : (
              <p className="catalog-empty">No inventory changes recorded yet.</p>
            )}
          </section>
        )}
      </div>

      <div className="catalog-list">
        <h3>Categories <span>{categories.length}</span></h3>
        <form className="catalog-category-form" onSubmit={createCategory}>
          <input required maxLength={80} placeholder="New category name" value={categoryDraft.name} onChange={(event) => setCategoryDraft({ ...categoryDraft, name: event.target.value })} />
          <input type="url" maxLength={2048} placeholder="Optional image URL" value={categoryDraft.image} onChange={(event) => setCategoryDraft({ ...categoryDraft, image: event.target.value })} />
          <button className="primary" type="submit" disabled={busy}><Plus size={14} /> Add category</button>
        </form>
        {categories.map((category) => (
          <article className="catalog-item" key={category._id}>
            <div className="catalog-item-copy"><strong>{category.name}</strong><span>{category.visible ? 'Visible' : 'Hidden'}</span></div>
            <div className="catalog-item-actions">
              <button className="secondary" type="button" onClick={() => updateCategory(category, { visible: !category.visible })}>{category.visible ? 'Hide' : 'Show'}</button>
              <button className="danger" type="button" onClick={() => deleteCategory(category)}>Delete</button>
            </div>
          </article>
        ))}
      </div>

      <style>{`
        .catalog-panel { display: grid; gap: 22px; }
        .catalog-heading, .catalog-form-actions, .catalog-item-actions, .catalog-list-heading { display: flex; align-items: center; gap: 10px; }
        .catalog-heading { justify-content: space-between; }
        .catalog-heading h2, .catalog-form h3, .catalog-list h3 { margin: 0; }
        .catalog-heading p { margin: 6px 0 0; color: var(--market-muted); }
        .catalog-form { display: grid; gap: 16px; padding: 18px; border: 1px solid var(--market-border); border-radius: 14px; background: var(--market-surface); }
        .catalog-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
        .catalog-fields label { display: grid; gap: 7px; color: var(--market-muted); font-size: 13px; }
        .catalog-fields input, .catalog-fields select, .catalog-fields textarea { width: 100%; padding: 10px 12px; color: var(--market-purple-deep); background: var(--market-bg); border: 1px solid var(--market-border); border-radius: 9px; font: inherit; }
        .catalog-fields .catalog-description { grid-column: 1 / -1; }
        .catalog-fields .catalog-check { display: flex; align-items: center; gap: 8px; }
        .catalog-check input { width: auto; }
        .catalog-category-form { display: grid; grid-template-columns: 1fr 1fr auto; gap: 10px; }
        .catalog-category-form input { min-width: 0; padding: 10px 12px; color: var(--market-purple-deep); background: var(--market-bg); border: 1px solid var(--market-border); border-radius: 9px; font: inherit; }
        .catalog-category-form .primary { display: inline-flex; align-items: center; justify-content: center; gap: 7px; padding: 9px 12px; color: var(--market-surface); background: var(--market-purple-deep); border: 0; border-radius: 8px; cursor: pointer; font: inherit; font-weight: 600; }
        .catalog-form-actions .primary, .catalog-form-actions .secondary, .catalog-heading .secondary, .catalog-item-actions button { display: inline-flex; align-items: center; justify-content: center; gap: 7px; padding: 9px 12px; border: 1px solid var(--market-border); border-radius: 8px; cursor: pointer; font: inherit; font-weight: 600; }
        .catalog-form-actions .primary { color: var(--market-surface); background: var(--market-purple-deep); border-color: var(--market-purple-deep); }
        .catalog-form-actions .secondary, .catalog-heading .secondary, .catalog-item-actions .secondary { color: var(--market-purple-deep); background: var(--market-surface); }
        .catalog-item-actions .danger { color: var(--market-purple-deep); background: transparent; }
        .catalog-form-actions button:disabled, .catalog-item-actions button:disabled, .catalog-heading button:disabled { opacity: .6; cursor: wait; }
        .catalog-message { padding: 11px 13px; border-radius: 9px; }
        .catalog-message.error { color: var(--market-status-text); background: var(--market-status-bg); }
        .catalog-message.success { color: var(--market-status-text); background: var(--market-status-bg); }
        .catalog-list { display: grid; gap: 12px; }
        .catalog-list h3 { display: flex; align-items: center; gap: 8px; }
        .catalog-list-heading { justify-content: space-between; }
        .catalog-list-heading input { min-width: 220px; padding: 9px 11px; color: var(--market-purple-deep); background: var(--market-bg); border: 1px solid var(--market-border); border-radius: 9px; font: inherit; }
        .catalog-list-heading select, .catalog-list-heading button { padding: 9px 11px; color: var(--market-purple-deep); background: var(--market-surface); border: 1px solid var(--market-border); border-radius: 9px; font: inherit; }
        .catalog-selection-bar { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; color: var(--market-muted); font-size: 13px; }
        .catalog-selection-bar label, .catalog-item-select { display: inline-flex; align-items: center; gap: 8px; }
        .catalog-selection-bar button { padding: 8px 11px; color: var(--market-purple-deep); background: var(--market-surface); border: 1px solid var(--market-border); border-radius: 8px; font: inherit; }
        .catalog-bulk-form { display: grid; gap: 14px; padding: 16px; border: 1px solid var(--market-status-border); border-radius: 12px; background: var(--market-surface); }
        .catalog-bulk-heading { display: flex; justify-content: space-between; align-items: end; gap: 14px; }
        .catalog-bulk-heading h4, .catalog-bulk-heading p { margin: 0; }
        .catalog-bulk-heading p, .catalog-bulk-description { color: var(--market-muted); font-size: 13px; }
        .catalog-bulk-heading label, .catalog-bulk-fields label, .catalog-bulk-single-field, .catalog-bulk-stock-list label { display: grid; gap: 6px; color: var(--market-muted); font-size: 13px; }
        .catalog-bulk-form input, .catalog-bulk-form select { min-width: 0; padding: 9px 11px; color: var(--market-purple-deep); background: var(--market-bg); border: 1px solid var(--market-border); border-radius: 8px; font: inherit; }
        .catalog-bulk-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
        .catalog-bulk-stock-list { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; max-height: 360px; overflow: auto; }
        .catalog-bulk-stock-list fieldset { display: grid; align-content: start; gap: 10px; min-width: 0; padding: 12px; border: 1px solid var(--market-border); border-radius: 9px; }
        .catalog-bulk-stock-list legend { padding: 0 5px; color: var(--market-purple-deep); font-weight: 600; }
        .catalog-bulk-description { margin: 0; }
        .catalog-bulk-form > button { justify-self: start; padding: 9px 13px; border: 1px solid var(--market-purple-deep); border-radius: 8px; color: var(--market-surface); background: var(--market-purple-deep); cursor: pointer; font: inherit; font-weight: 600; }
        .catalog-bulk-form > button.danger { border-color: var(--market-purple-deep); background: var(--market-purple-deep); }
        .catalog-bulk-form > button:disabled { opacity: .6; cursor: wait; }
        .catalog-pagination { display: flex; justify-content: center; align-items: center; gap: 14px; }
        .catalog-pagination button { padding: 8px 12px; color: var(--market-purple-deep); background: var(--market-surface); border: 1px solid var(--market-border); border-radius: 8px; font: inherit; }
        .catalog-history { display: grid; gap: 10px; padding: 14px; border: 1px solid var(--market-border); border-radius: 12px; background: var(--market-bg); }
        .catalog-history h4 { margin: 0; }
        .catalog-history-table { display: grid; gap: 8px; max-height: 420px; overflow: auto; }
        .catalog-history-table article { display: grid; gap: 4px; padding: 10px; border: 1px solid var(--market-border); border-radius: 8px; font-size: 13px; }
        .catalog-history-table span, .catalog-history-table p { margin: 0; color: var(--market-muted); overflow-wrap: anywhere; }
        .catalog-adjustment { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px; padding: 14px; border: 1px solid var(--market-border); border-radius: 12px; background: var(--market-bg); }
        .catalog-adjustment h4, .catalog-adjustment .catalog-form-actions { grid-column: 1 / -1; margin: 0; }
        .catalog-adjustment label { display: grid; gap: 7px; color: var(--market-muted); font-size: 13px; }
        .catalog-adjustment input, .catalog-adjustment select { width: 100%; padding: 10px 12px; color: var(--market-purple-deep); background: var(--market-surface); border: 1px solid var(--market-border); border-radius: 9px; font: inherit; }
        .catalog-list h3 span { padding: 2px 8px; border-radius: 99px; background: var(--market-purple-soft); font-size: 12px; }
        .catalog-item { display: flex; align-items: flex-start; gap: 12px; padding: 14px; border: 1px solid var(--market-border); border-radius: 12px; }
        .catalog-item-icon { display: grid; place-items: center; width: 36px; height: 36px; flex: 0 0 auto; border-radius: 10px; color: var(--market-purple-deep); background: var(--market-purple-soft); }
        .catalog-item-copy { min-width: 0; flex: 1; display: grid; gap: 4px; }
        .catalog-item-copy > span, .catalog-item-copy p, .catalog-empty { color: var(--market-muted); font-size: 13px; }
        .catalog-item-copy p { margin: 0; overflow-wrap: anywhere; }
        .catalog-empty { margin: 0; padding: 16px; border: 1px dashed var(--market-border); border-radius: 10px; }
        @media (max-width: 700px) { .catalog-fields { grid-template-columns: 1fr; } .catalog-fields .catalog-description { grid-column: auto; } .catalog-item { flex-wrap: wrap; } .catalog-item-actions { width: 100%; margin-left: 48px; flex-wrap: wrap; } .catalog-category-form { grid-template-columns: 1fr; } .catalog-list-heading { align-items: stretch; flex-direction: column; } .catalog-list-heading input { min-width: 0; width: 100%; } .catalog-bulk-heading { align-items: stretch; flex-direction: column; } .catalog-bulk-heading label { max-width: none; } }
      `}</style>
    </section>
  );
}
