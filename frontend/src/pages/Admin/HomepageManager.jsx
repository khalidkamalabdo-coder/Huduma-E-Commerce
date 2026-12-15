import { useCallback, useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  ImagePlus,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { BACKEND_URL, secureFetch } from '../../Auth/authApi';

const sectionDefaults = [
  { key: 'trust-strip', title: 'Shop with confidence', visible: true, displayOrder: 10 },
  { key: 'categories', title: 'Shop by category', visible: true, displayOrder: 20 },
  { key: 'featured-products', title: 'Featured products', visible: true, displayOrder: 30 },
  { key: 'new-arrivals', title: 'New arrivals', visible: true, displayOrder: 40 },
  { key: 'promotions', title: 'Special deals', visible: true, displayOrder: 50 },
  { key: 'catalog', title: 'Explore the marketplace', visible: true, displayOrder: 60 },
  { key: 'featured-callout', title: 'Explore featured listings', visible: true, displayOrder: 70 },
  { key: 'why-huduma', title: 'A marketplace designed around you', visible: true, displayOrder: 80 },
  { key: 'final-cta', title: 'Make room for something great.', visible: true, displayOrder: 90 },
];

const emptyBanner = {
  title: '',
  description: '',
  imageUrl: '',
  buttonLabel: '',
  destination: '#public-catalog',
  visible: true,
  displayOrder: 10,
};

const defaultHero = {
  mode: 'automatic',
  enabled: true,
  title: '',
  subtitle: '',
  productId: null,
  imageUrl: '',
  buttonLabel: 'Shop now',
  destination: '#public-catalog',
};

const imageSource = (image) => (
  image?.startsWith('/uploads/') ? `${BACKEND_URL}${image}` : image || ''
);

async function readJson(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || 'The homepage request failed.');
  return data;
}

export default function HomepageManager() {
  const [banners, setBanners] = useState([]);
  const [sections, setSections] = useState(sectionDefaults);
  const [draft, setDraft] = useState(emptyBanner);
  const [imageFile, setImageFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [editingId, setEditingId] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingBanner, setSavingBanner] = useState(false);
  const [savingSections, setSavingSections] = useState(false);
  const [hero, setHero] = useState(defaultHero);
  const [heroProducts, setHeroProducts] = useState([]);
  const [selectedHeroProduct, setSelectedHeroProduct] = useState(null);
  const [heroProductSearch, setHeroProductSearch] = useState('');
  const [heroProductPage, setHeroProductPage] = useState(1);
  const [heroProductTotal, setHeroProductTotal] = useState(0);
  const [heroImageFile, setHeroImageFile] = useState(null);
  const [heroPreviewUrl, setHeroPreviewUrl] = useState('');
  const [savingHero, setSavingHero] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const data = await readJson(await secureFetch('/api/auth/admin/settings'));
      setBanners(Array.isArray(data.settings?.homeBanners) ? data.settings.homeBanners : []);
      setSections(Array.isArray(data.settings?.homeSections) ? data.settings.homeSections : sectionDefaults);
      const loadedHero = data.settings?.homeHero || defaultHero;
      setHero({ ...defaultHero, ...loadedHero });
      setHeroPreviewUrl(imageSource(loadedHero.imageUrl));
    } catch (loadError) {
      setError(loadError.message || 'Unable to load homepage settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadHeroProducts = useCallback(async () => {
    try {
      const query = new URLSearchParams({
        search: heroProductSearch,
        page: String(heroProductPage),
        limit: '50',
      });
      if (hero.productId) query.set('selectedId', hero.productId);
      const data = await readJson(await secureFetch(`/api/auth/admin/homepage-products?${query}`));
      setHeroProducts(Array.isArray(data.products) ? data.products : []);
      setHeroProductTotal(Number(data.total) || 0);
      setSelectedHeroProduct(data.selectedProduct || null);
    } catch (loadError) {
      setError(loadError.message || 'Unable to load products for the homepage hero.');
    }
  }, [hero.productId, heroProductPage, heroProductSearch]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadHeroProducts(), 250);
    return () => window.clearTimeout(timer);
  }, [loadHeroProducts]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const clearDraft = () => {
    setDraft({ ...emptyBanner, displayOrder: (banners.length + 1) * 10 });
    setEditingId('');
    setImageFile(null);
    setPreviewUrl('');
  };

  const uploadImage = async () => {
    if (!imageFile) return draft.imageUrl;
    const body = new FormData();
    body.append('image', imageFile);
    const data = await readJson(await secureFetch('/api/admin/products/image', {
      method: 'POST',
      body,
    }));
    return data.image;
  };

  const persistHero = async (heroToSave, imageFileToUpload = heroImageFile) => {
    setError('');
    setNotice('');
    setSavingHero(true);
    try {
      let imageUrl = heroToSave.imageUrl || '';
      if (imageFileToUpload) {
        const body = new FormData();
        body.append('image', imageFileToUpload);
        const data = await readJson(await secureFetch('/api/admin/products/image', {
          method: 'POST',
          body,
        }));
        imageUrl = data.image;
      }
      if (heroToSave.mode === 'custom' && !imageUrl) {
        throw new Error('Upload a banner image before saving custom image mode.');
      }
      const data = await readJson(await secureFetch('/api/auth/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ homeHero: { ...heroToSave, imageUrl } }),
      }));
      const savedHero = { ...defaultHero, ...data.settings?.homeHero, imageUrl };
      setHero(savedHero);
      setHeroImageFile(null);
      setHeroPreviewUrl(imageSource(savedHero.imageUrl));
      setNotice('Homepage hero settings saved.');
    } catch (saveError) {
      setError(saveError.message || 'Unable to save homepage hero settings.');
    } finally {
      setSavingHero(false);
    }
  };

  const saveHero = (event) => {
    event.preventDefault();
    void persistHero(hero);
  };

  const restoreAutomaticHero = () => {
    setHero(defaultHero);
    setHeroImageFile(null);
    setHeroPreviewUrl('');
    void persistHero(defaultHero, null);
  };

  const handleHeroImageChange = (event) => {
    const file = event.target.files?.[0] || null;
    setError('');
    setHeroImageFile(file);
    if (!file) {
      setHeroPreviewUrl(imageSource(hero.imageUrl));
      return;
    }
    if (file.size > 10 * 1024 * 1024 ||
      !['image/jpeg', 'image/png', 'image/gif', 'image/webp'].includes(file.type)) {
      setHeroImageFile(null);
      setHeroPreviewUrl(imageSource(hero.imageUrl));
      setError('Choose a JPEG, PNG, GIF, or WebP image no larger than 10 MB.');
      event.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setHeroPreviewUrl(String(reader.result || ''));
    reader.onerror = () => {
      setHeroPreviewUrl('');
      setError('Unable to preview this image.');
    };
    reader.readAsDataURL(file);
  };

  const saveBanner = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setSavingBanner(true);
    try {
      const imageUrl = await uploadImage();
      if (!imageUrl) throw new Error('Upload a banner image before saving.');
      const banner = {
        ...draft,
        ...(editingId ? { _id: editingId } : {}),
        imageUrl,
        displayOrder: Number(draft.displayOrder),
      };
      const nextBanners = editingId
        ? banners.map((item) => item._id === editingId ? banner : item)
        : [...banners, banner];
      const data = await readJson(await secureFetch('/api/auth/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ homeBanners: nextBanners }),
      }));
      setBanners(Array.isArray(data.settings?.homeBanners) ? data.settings.homeBanners : nextBanners);
      setNotice(editingId ? 'Homepage banner updated.' : 'Homepage banner created.');
      clearDraft();
    } catch (saveError) {
      setError(saveError.message || 'Unable to save homepage banner.');
    } finally {
      setSavingBanner(false);
    }
  };

  const updateBanners = async (nextBanners, successMessage) => {
    setError('');
    setNotice('');
    setSavingBanner(true);
    try {
      const data = await readJson(await secureFetch('/api/auth/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ homeBanners: nextBanners }),
      }));
      setBanners(Array.isArray(data.settings?.homeBanners) ? data.settings.homeBanners : nextBanners);
      setNotice(successMessage);
    } catch (saveError) {
      setError(saveError.message || 'Unable to update homepage banners.');
    } finally {
      setSavingBanner(false);
    }
  };

  const updateSections = async () => {
    setError('');
    setNotice('');
    setSavingSections(true);
    try {
      const data = await readJson(await secureFetch('/api/auth/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ homeSections: sections }),
      }));
      setSections(Array.isArray(data.settings?.homeSections) ? data.settings.homeSections : sections);
      setNotice('Homepage sections saved.');
    } catch (saveError) {
      setError(saveError.message || 'Unable to save homepage sections.');
    } finally {
      setSavingSections(false);
    }
  };

  const moveItem = (items, index, direction) => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= items.length) return items;
    const next = [...items];
    [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
    return next.map((item, itemIndex) => ({ ...item, displayOrder: (itemIndex + 1) * 10 }));
  };

  const editBanner = (banner) => {
    setEditingId(banner._id);
    setDraft({ ...banner });
    setImageFile(null);
    setPreviewUrl(imageSource(banner.imageUrl));
    setError('');
  };

  const handleImageChange = (event) => {
    const file = event.target.files?.[0] || null;
    setError('');
    setImageFile(file);
    if (!file) {
      setPreviewUrl('');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setImageFile(null);
      setPreviewUrl('');
      setError('Choose an image no larger than 10 MB.');
      event.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setPreviewUrl(String(reader.result || ''));
    reader.onerror = () => {
      setPreviewUrl('');
      setError('Unable to preview this image.');
    };
    reader.readAsDataURL(file);
  };

  const previewProduct = hero.mode === 'product'
    ? selectedHeroProduct || heroProducts.find((item) => String(item._id) === String(hero.productId))
    : heroProducts[0];
  const heroPreviewImage = hero.mode === 'custom'
    ? heroPreviewUrl || imageSource(hero.imageUrl)
    : imageSource(previewProduct?.image);

  if (loading) {
    return <section className="panel"><div className="empty">Loading homepage settings…</div></section>;
  }

  return (
    <section className="panel homepage-manager">
      <header className="homepage-heading">
        <div>
          <h2>Homepage management</h2>
          <p>Manage the Buyer homepage showcase, legacy banners, and the order and visibility of supported sections.</p>
        </div>
        <button className="secondary" type="button" onClick={() => void load()} disabled={savingBanner || savingSections}>
          Refresh
        </button>
      </header>
      {error && <div className="alert" role="alert">{error}</div>}
      {notice && <div className="note" role="status">{notice}</div>}

      <section className="homepage-cms-section homepage-hero-settings" aria-labelledby="homepage-hero-settings-title">
        <div className="homepage-section-heading">
          <div>
            <h3 id="homepage-hero-settings-title">Buyer homepage hero</h3>
            <p>Choose the live showcase mode. Automatic mode follows the newest eligible published listing.</p>
          </div>
        </div>
        <form className="homepage-hero-form" onSubmit={saveHero}>
          <label className="homepage-checkbox homepage-hero-enabled">
            <input
              type="checkbox"
              checked={hero.enabled}
              onChange={(event) => setHero({ ...hero, enabled: event.target.checked })}
            />
            Show the homepage hero
          </label>
          <label>
            Display mode
            <select
              value={hero.mode}
              onChange={(event) => setHero({ ...hero, mode: event.target.value })}
              aria-label="Homepage hero display mode"
            >
              <option value="automatic">Automatic latest products</option>
              <option value="product">Manually selected product</option>
              <option value="custom">Custom banner image</option>
            </select>
          </label>
          {hero.mode === 'automatic' && (
            <p className="homepage-hero-help">The latest five published products from active Admins and approved Sellers are eligible for the subtle rotating showcase.</p>
          )}
          {hero.mode === 'product' && (
            <div className="homepage-hero-product-picker">
              <label>
                Search eligible products
                <input
                  type="search"
                  value={heroProductSearch}
                  onChange={(event) => {
                    setHeroProductSearch(event.target.value);
                    setHeroProductPage(1);
                  }}
                  placeholder="Search name, category, or brand"
                />
              </label>
              <label>
                Featured product
                <select
                  required={hero.enabled}
                  disabled={savingHero || !hero.enabled}
                  value={hero.productId || ''}
                  onChange={(event) => {
                    const product = heroProducts.find((item) => String(item._id) === event.target.value);
                    setSelectedHeroProduct(product || null);
                    setHero({ ...hero, productId: event.target.value || null });
                  }}
                >
                  <option value="">Select a published product</option>
                  {selectedHeroProduct && !heroProducts.some((item) => String(item._id) === String(selectedHeroProduct._id)) && (
                    <option value={selectedHeroProduct._id}>{selectedHeroProduct.name} — current selection</option>
                  )}
                  {heroProducts.map((product) => (
                    <option key={product._id} value={product._id}>
                      {product.name} · {product.category || 'Marketplace'} · KES {Number(product.price || 0).toLocaleString()}
                    </option>
                  ))}
                </select>
              </label>
              {heroProductPage * 50 < heroProductTotal && (
                <button className="secondary" type="button" onClick={() => setHeroProductPage((page) => page + 1)}>
                  Load more products
                </button>
              )}
              {heroProductTotal === 0 && <p className="homepage-hero-help">No eligible products are currently available to feature.</p>}
            </div>
          )}
          {hero.mode === 'custom' && (
            <label>
              Custom banner image
              <input type="file" accept="image/jpeg,image/png,image/gif,image/webp" onChange={handleHeroImageChange} />
            </label>
          )}
          {hero.mode === 'custom' && heroImageFile && <span className="homepage-hero-file"><Upload size={13} /> {heroImageFile.name}</span>}
          <div className="homepage-hero-copy-fields">
            <label>
              Hero title
              <input maxLength={160} value={hero.title} onChange={(event) => setHero({ ...hero, title: event.target.value })} />
            </label>
            <label>
              Subtitle
              <textarea rows={3} maxLength={1000} value={hero.subtitle} onChange={(event) => setHero({ ...hero, subtitle: event.target.value })} />
            </label>
          </div>
          <div className="homepage-hero-copy-fields">
            <label>
              Action label
              <input maxLength={40} required value={hero.buttonLabel} onChange={(event) => setHero({ ...hero, buttonLabel: event.target.value })} />
            </label>
            {hero.mode === 'custom' && (
              <label>
                Action destination
                <input maxLength={2048} required value={hero.destination} onChange={(event) => setHero({ ...hero, destination: event.target.value })} placeholder="/buyer or #public-catalog" />
              </label>
            )}
          </div>
          <div className="homepage-hero-preview" aria-label="Homepage hero preview">
            {heroPreviewImage
              ? <img src={heroPreviewImage} alt="Homepage hero preview" />
              : <div className="homepage-hero-preview-empty"><ImagePlus size={25} /><span>Product image preview</span></div>}
            <div className="homepage-hero-preview-copy">
              <span>{hero.title || (hero.mode === 'automatic' ? 'LATEST FROM HUDUMA SELLERS' : 'HUDUMA MARKETPLACE SPOTLIGHT')}</span>
              <strong>{hero.mode === 'custom' ? hero.title || 'Your custom banner' : previewProduct?.name || 'Your featured product'}</strong>
              <small>{hero.subtitle || previewProduct?.description || 'Your subtitle and product details appear here.'}</small>
            </div>
          </div>
          <div className="homepage-form-actions">
            <button className="primary" type="submit" disabled={savingHero}>
              <Save size={15} />{savingHero ? 'Saving…' : 'Save hero settings'}
            </button>
            <button className="secondary" type="button" onClick={restoreAutomaticHero} disabled={savingHero}>
              Restore automatic mode
            </button>
          </div>
        </form>
      </section>

      <section className="homepage-cms-section" aria-labelledby="homepage-banners-title">
        <div className="homepage-section-heading">
          <div><h3 id="homepage-banners-title">Legacy CMS banners</h3><p>Existing CMS banner records remain available alongside the dedicated homepage hero settings.</p></div>
        </div>
        <div className="homepage-banner-layout">
          <div className="homepage-banner-list">
            {banners.length ? [...banners].sort((a, b) => a.displayOrder - b.displayOrder).map((banner, index, ordered) => (
              <article className="homepage-banner-card" key={banner._id}>
                <img src={imageSource(banner.imageUrl)} alt="" />
                <div className="homepage-banner-card-copy">
                  <strong>{banner.title}</strong>
                  <span>{banner.visible ? 'Published' : 'Hidden'} · Order {banner.displayOrder}</span>
                  <small>{banner.buttonLabel} → {banner.destination}</small>
                </div>
                <div className="homepage-row-actions">
                  <button type="button" className="secondary" aria-label={`Move ${banner.title} up`} disabled={index === 0 || savingBanner} onClick={() => void updateBanners(moveItem(ordered, index, -1), 'Banner order updated.')}><ChevronUp size={15} /></button>
                  <button type="button" className="secondary" aria-label={`Move ${banner.title} down`} disabled={index === ordered.length - 1 || savingBanner} onClick={() => void updateBanners(moveItem(ordered, index, 1), 'Banner order updated.')}><ChevronDown size={15} /></button>
                  <button type="button" className="secondary" aria-label={`${banner.visible ? 'Hide' : 'Publish'} ${banner.title}`} disabled={savingBanner} onClick={() => void updateBanners(banners.map((item) => item._id === banner._id ? { ...item, visible: !item.visible } : item), 'Banner visibility updated.')}>
                    {banner.visible ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                  <button type="button" className="secondary" onClick={() => editBanner(banner)} disabled={savingBanner}>Edit</button>
                  <button type="button" className="secondary" aria-label={`Delete ${banner.title}`} disabled={savingBanner} onClick={() => {
                    if (window.confirm(`Delete homepage banner "${banner.title}"?`)) {
                      void updateBanners(banners.filter((item) => item._id !== banner._id), 'Banner deleted.');
                    }
                  }}><Trash2 size={15} /></button>
                </div>
              </article>
            )) : <p className="homepage-empty">No legacy CMS banners are configured.</p>}
          </div>

          <form className="homepage-banner-form" onSubmit={saveBanner}>
            <h4>{editingId ? 'Edit banner' : 'Create banner'}</h4>
            <label>
              Banner image
              <input type="file" accept="image/jpeg,image/png,image/gif,image/webp" onChange={handleImageChange} />
            </label>
            {previewUrl ? <img className="homepage-banner-preview" src={previewUrl} alt="Banner preview" /> : (
              <div className="homepage-banner-placeholder"><ImagePlus size={24} /><span>Image preview</span></div>
            )}
            <label>Headline<input required maxLength={160} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></label>
            <label>Subtitle / description<textarea rows={3} maxLength={1000} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} /></label>
            <div className="homepage-form-row">
              <label>CTA label<input required maxLength={40} value={draft.buttonLabel} onChange={(event) => setDraft({ ...draft, buttonLabel: event.target.value })} /></label>
              <label>Destination<input required maxLength={2048} value={draft.destination} onChange={(event) => setDraft({ ...draft, destination: event.target.value })} placeholder="/buyer or #public-catalog" /></label>
            </div>
            <div className="homepage-form-row">
              <label>Display order<input type="number" min="0" max="1000" step="1" value={draft.displayOrder} onChange={(event) => setDraft({ ...draft, displayOrder: event.target.value })} /></label>
              <label className="homepage-checkbox"><input type="checkbox" checked={draft.visible} onChange={(event) => setDraft({ ...draft, visible: event.target.checked })} /> Published</label>
            </div>
            <div className="homepage-form-actions">
              <button className="primary" type="submit" disabled={savingBanner}>
                <Save size={15} />{savingBanner ? 'Saving…' : editingId ? 'Save banner' : 'Create banner'}
              </button>
              {editingId && <button className="secondary" type="button" onClick={clearDraft} disabled={savingBanner}><X size={15} />Cancel edit</button>}
              {imageFile && <span><Upload size={13} /> {imageFile.name}</span>}
            </div>
          </form>
        </div>
      </section>

      <section className="homepage-cms-section" aria-labelledby="homepage-sections-title">
        <div className="homepage-section-heading">
          <div><h3 id="homepage-sections-title">Homepage sections</h3><p>Use the arrows to reorder. Popular products are not offered because no dependable popularity ranking is currently exposed to this homepage.</p></div>
        </div>
        <div className="homepage-sections-list">
          {[...sections].sort((a, b) => a.displayOrder - b.displayOrder).map((section, index, ordered) => (
            <div className="homepage-section-row" key={section.key}>
              <div className="homepage-row-actions">
                <button type="button" className="secondary" aria-label={`Move ${section.title} up`} disabled={index === 0 || savingSections} onClick={() => setSections(moveItem(ordered, index, -1))}><ChevronUp size={15} /></button>
                <button type="button" className="secondary" aria-label={`Move ${section.title} down`} disabled={index === ordered.length - 1 || savingSections} onClick={() => setSections(moveItem(ordered, index, 1))}><ChevronDown size={15} /></button>
              </div>
              <label className="homepage-section-title">Section title<input maxLength={100} value={section.title} onChange={(event) => setSections((current) => current.map((item) => item.key === section.key ? { ...item, title: event.target.value } : item))} /></label>
              <span className="homepage-section-key">{section.key.replace(/-/g, ' ')}</span>
              <label className="homepage-checkbox"><input type="checkbox" checked={section.visible} onChange={(event) => setSections((current) => current.map((item) => item.key === section.key ? { ...item, visible: event.target.checked } : item))} /> Visible</label>
            </div>
          ))}
        </div>
        <button className="primary homepage-save-sections" type="button" onClick={() => void updateSections()} disabled={savingSections}>
          <Save size={15} />{savingSections ? 'Saving…' : 'Save section settings'}
        </button>
      </section>

      <style>{`
        .homepage-manager { display:grid; gap:20px; }
        .homepage-heading,.homepage-section-heading { display:flex; align-items:flex-start; justify-content:space-between; gap:14px; }
        .homepage-heading h2,.homepage-section-heading h3 { margin:0; color:var(--text-main); }
        .homepage-heading p,.homepage-section-heading p { margin:6px 0 0; color:var(--text-muted); font-size:13px; line-height:1.55; }
        .homepage-cms-section { display:grid; gap:14px; padding:18px; border:1px solid var(--border); border-radius:14px; background:var(--card-bg); }
        .homepage-hero-form { display:grid; gap:12px; }
        .homepage-hero-form>label,.homepage-hero-product-picker label { display:grid; gap:6px; color:var(--text-muted); font-size:12px; }
        .homepage-hero-form input:not([type=file]):not([type=checkbox]),.homepage-hero-form textarea,.homepage-hero-form select { min-width:0; width:100%; padding:9px 10px; border:1px solid var(--border); border-radius:9px; color:var(--text-main); background:var(--input-bg); font:inherit; }
        .homepage-hero-form input[type=file] { width:100%; color:var(--text-muted); font:inherit; }
        .homepage-hero-enabled { justify-self:start; }
        .homepage-hero-help { margin:0; color:var(--text-muted); font-size:12px; line-height:1.55; }
        .homepage-hero-product-picker,.homepage-hero-copy-fields { min-width:0; display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; align-items:end; }
        .homepage-hero-product-picker>button { justify-self:start; }
        .homepage-hero-file { display:inline-flex; align-items:center; gap:5px; color:var(--text-muted); font-size:11px; }
        .homepage-hero-preview { position:relative; min-width:0; min-height:170px; overflow:hidden; display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); align-items:center; border:1px solid var(--border); border-radius:14px; background:linear-gradient(120deg,#fff7fc,#efe3fb); }
        .homepage-hero-preview>img { width:100%; height:100%; min-height:170px; max-height:240px; object-fit:cover; background:rgba(201,167,240,.12); }
        .homepage-hero-preview-copy { min-width:0; display:grid; gap:9px; padding:18px; color:var(--text-main); }
        .homepage-hero-preview-copy span { color:var(--market-purple); font-size:9px; font-weight:900; letter-spacing:.1em; }
        .homepage-hero-preview-copy strong { overflow-wrap:anywhere; font-size:clamp(16px,2vw,22px); }
        .homepage-hero-preview-copy small { display:-webkit-box; overflow:hidden; -webkit-line-clamp:3; -webkit-box-orient:vertical; color:var(--text-muted); font-size:11px; line-height:1.5; }
        .homepage-hero-preview-empty { min-height:170px; display:grid; place-content:center; justify-items:center; gap:7px; color:var(--text-muted); font-size:11px; }
        .homepage-banner-layout { display:grid; grid-template-columns:minmax(0,1.1fr) minmax(280px,.9fr); gap:18px; align-items:start; }
        .homepage-banner-list,.homepage-sections-list { display:grid; gap:10px; min-width:0; }
        .homepage-banner-card { min-width:0; display:grid; grid-template-columns:88px minmax(0,1fr) auto; align-items:center; gap:12px; padding:11px; border:1px solid var(--border); border-radius:12px; background:var(--panel-bg); }
        .homepage-banner-card > img { width:88px; height:62px; object-fit:cover; border-radius:9px; background:var(--bg); }
        .homepage-banner-card-copy { min-width:0; display:grid; gap:5px; }
        .homepage-banner-card-copy strong,.homepage-banner-card-copy span,.homepage-banner-card-copy small { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        .homepage-banner-card-copy strong { color:var(--text-main); }
        .homepage-banner-card-copy span,.homepage-banner-card-copy small { color:var(--text-muted); font-size:11px; }
        .homepage-row-actions { display:flex; align-items:center; gap:5px; }
        .homepage-row-actions button { min-width:34px; min-height:34px; padding:6px; display:inline-flex; align-items:center; justify-content:center; }
        .homepage-banner-form { display:grid; gap:11px; padding:15px; border:1px solid var(--border); border-radius:12px; background:var(--panel-bg); }
        .homepage-banner-form h4 { margin:0; color:var(--text-main); }
        .homepage-banner-form label,.homepage-section-title { display:grid; gap:6px; color:var(--text-muted); font-size:12px; }
        .homepage-banner-form input:not([type=file]):not([type=checkbox]),.homepage-banner-form textarea,.homepage-section-row input:not([type=checkbox]) { min-width:0; width:100%; padding:9px 10px; border:1px solid var(--border); border-radius:9px; color:var(--text-main); background:var(--input-bg); font:inherit; }
        .homepage-banner-form input[type=file] { width:100%; color:var(--text-muted); font:inherit; }
        .homepage-banner-preview,.homepage-banner-placeholder { width:100%; height:130px; display:grid; place-items:center; object-fit:cover; border:1px dashed var(--border); border-radius:10px; color:var(--text-muted); background:var(--bg); }
        .homepage-banner-placeholder { align-content:center; gap:7px; font-size:12px; }
        .homepage-form-row { min-width:0; display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; }
        .homepage-checkbox { display:flex !important; align-items:center; gap:8px; min-height:38px; }
        .homepage-checkbox input { accent-color:var(--market-purple); }
        .homepage-form-actions { display:flex; align-items:center; flex-wrap:wrap; gap:8px; }
        .homepage-form-actions button,.homepage-save-sections { display:inline-flex; align-items:center; justify-content:center; gap:7px; }
        .homepage-form-actions span { display:inline-flex; align-items:center; gap:5px; max-width:100%; overflow-wrap:anywhere; color:var(--text-muted); font-size:11px; }
        .homepage-empty { padding:14px; border:1px dashed var(--border); border-radius:10px; color:var(--text-muted); font-size:13px; }
        .homepage-section-row { min-width:0; display:grid; grid-template-columns:auto minmax(150px,1fr) minmax(110px,.55fr) auto; align-items:center; gap:12px; padding:10px; border:1px solid var(--border); border-radius:11px; background:var(--panel-bg); }
        .homepage-section-key { color:var(--text-muted); font-size:11px; text-transform:capitalize; }
        .homepage-save-sections { justify-self:start; }
        @media(max-width:900px) { .homepage-banner-layout { grid-template-columns:1fr; } }
        @media(max-width:600px) {
          .homepage-cms-section { padding:12px; }
          .homepage-hero-product-picker,.homepage-hero-copy-fields { grid-template-columns:1fr; }
          .homepage-hero-preview { grid-template-columns:1fr; }
          .homepage-hero-preview>img { min-height:145px; max-height:180px; }
          .homepage-hero-preview-copy { padding:13px; }
          .homepage-banner-card { grid-template-columns:64px minmax(0,1fr); }
          .homepage-banner-card > img { width:64px; height:54px; }
          .homepage-banner-card .homepage-row-actions { grid-column:1/-1; justify-content:flex-end; }
          .homepage-section-row { grid-template-columns:auto minmax(0,1fr) auto; }
          .homepage-section-key { grid-column:2; grid-row:2; }
          .homepage-section-row > .homepage-checkbox { grid-column:3; grid-row:1/3; }
          .homepage-form-row { grid-template-columns:1fr; }
          .homepage-heading { align-items:flex-start; }
        }
      `}</style>
    </section>
  );
}
