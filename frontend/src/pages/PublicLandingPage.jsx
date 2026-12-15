import { cloneElement, useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Building2,
  CircleUserRound,
  Grid2X2,
  Heart,
  Home,
  LifeBuoy,
  Menu,
  PackageCheck,
  Search,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Star,
  Store,
  UsersRound,
  X,
  Zap,
} from "lucide-react";
import { BACKEND_URL, hasAuthenticatedTab } from "../Auth/authApi";
import "./PublicLandingPage.css";

const moneyText = (value) =>
  `KES ${Number(value || 0).toLocaleString("en-KE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const productPrice = (product) => {
  const price = Number(product?.price || 0);
  const discountPrice = Number(product?.discountPrice);
  return Number.isFinite(discountPrice) && discountPrice > 0 && discountPrice < price
    ? discountPrice
    : price;
};

const HOMEPAGE_SECTION_DEFAULTS = [
  { key: "trust-strip", title: "Shop with confidence", visible: true, displayOrder: 10 },
  { key: "categories", title: "Shop by category", visible: true, displayOrder: 20 },
  { key: "featured-products", title: "Featured products", visible: true, displayOrder: 30 },
  { key: "new-arrivals", title: "New arrivals", visible: true, displayOrder: 40 },
  { key: "promotions", title: "Special deals", visible: true, displayOrder: 50 },
  { key: "catalog", title: "Explore the marketplace", visible: true, displayOrder: 60 },
  { key: "featured-callout", title: "Explore featured listings", visible: true, displayOrder: 70 },
  { key: "why-huduma", title: "A marketplace designed around you", visible: true, displayOrder: 80 },
  { key: "final-cta", title: "Make room for something great.", visible: true, displayOrder: 90 },
];

const safeBannerDestination = (value) => {
  if (typeof value !== "string" || [...value].some((character) => (
    character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127 || character === "\\"
  ))) return "#public-catalog";
  if ((value.startsWith("/") && !value.startsWith("//")) ||
    /^#[A-Za-z0-9][A-Za-z0-9_-]*$/.test(value)) return value;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password
      ? value
      : "#public-catalog";
  } catch {
    return "#public-catalog";
  }
};

const mediaSource = (value) => (
  typeof value === "string" && value.startsWith("/uploads/")
    ? `${BACKEND_URL}${value}`
    : value || ""
);

export default function PublicLandingPage() {
  const [catalog, setCatalog] = useState([]);
  const [featuredProducts, setFeaturedProducts] = useState([]);
  const [newArrivals, setNewArrivals] = useState([]);
  const [promotionalProducts, setPromotionalProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [settings, setSettings] = useState({});
  const [query, setQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [authenticated, setAuthenticated] = useState(hasAuthenticatedTab());
  const [failedLogoUrl, setFailedLogoUrl] = useState("");
  const [mobileMenuMounted, setMobileMenuMounted] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const menuButtonRef = useRef(null);
  const menuCloseRef = useRef(null);
  const menuDrawerRef = useRef(null);
  const menuCloseTimerRef = useRef(null);

  const loadCatalog = useCallback(async (search = "", category = "") => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ limit: "12" });
      if (search.trim()) params.set("q", search.trim());
      if (category) params.set("category", category);
      const response = await fetch(`${BACKEND_URL}/api/public/catalog?${params}`);
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.message || "Unable to load the marketplace catalog.");
      }
      setCatalog(Array.isArray(result.data) ? result.data : []);
      setFeaturedProducts(Array.isArray(result.featuredProducts)
        ? result.featuredProducts
        : (Array.isArray(result.data) ? result.data.filter((product) => product.featured) : []));
      setNewArrivals(Array.isArray(result.newArrivals) ? result.newArrivals : []);
      setPromotionalProducts(Array.isArray(result.promotionalProducts) ? result.promotionalProducts : []);
      setCategories(Array.isArray(result.categories) ? result.categories : []);
      setSettings(result.settings || {});
    } catch (loadError) {
      setError(loadError.message || "Unable to load the marketplace catalog.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => loadCatalog(), 0);
    return () => window.clearTimeout(timer);
  }, [loadCatalog]);

  useEffect(() => {
    const updateAuthState = () => setAuthenticated(hasAuthenticatedTab());
    window.addEventListener("storage", updateAuthState);
    return () => window.removeEventListener("storage", updateAuthState);
  }, []);

  const closeMobileMenu = useCallback(() => {
    setMobileMenuOpen(false);
    window.clearTimeout(menuCloseTimerRef.current);
    menuCloseTimerRef.current = window.setTimeout(() => {
      setMobileMenuMounted(false);
    }, 260);
  }, []);

  const openMobileMenu = useCallback(() => {
    window.clearTimeout(menuCloseTimerRef.current);
    setMobileMenuMounted(true);
    setMobileMenuOpen(true);
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    const menuButton = menuButtonRef.current;
    document.body.style.overflow = "hidden";
    menuCloseRef.current?.focus();

    const handleMenuKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeMobileMenu();
        return;
      }
      if (event.key !== "Tab" || !menuDrawerRef.current) return;
      const focusable = [...menuDrawerRef.current.querySelectorAll(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )];
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleMenuKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleMenuKeyDown);
      menuButton?.focus();
    };
  }, [mobileMenuOpen, closeMobileMenu]);

  useEffect(() => () => window.clearTimeout(menuCloseTimerRef.current), []);

  const submitSearch = (event) => {
    event.preventDefault();
    const search = query.trim();
    setSubmittedQuery(search);
    setActiveCategory("");
    loadCatalog(search);
    document.getElementById("public-catalog")?.scrollIntoView({ behavior: "smooth" });
  };

  const selectCategory = (category) => {
    setActiveCategory(category);
    setSubmittedQuery("");
    setQuery("");
    loadCatalog("", category);
    document.getElementById("public-catalog")?.scrollIntoView({ behavior: "smooth" });
  };

  const enabledBanners = (Array.isArray(settings.homeBanners) ? settings.homeBanners : [])
    .filter((banner) => banner.visible === true)
    .sort((left, right) => left.displayOrder - right.displayOrder);
  const homepageSections = (Array.isArray(settings.homeSections) ? settings.homeSections : HOMEPAGE_SECTION_DEFAULTS)
    .filter((section) => section.visible === true)
    .sort((left, right) => left.displayOrder - right.displayOrder);
  const marketplaceName = typeof settings.marketplaceName === "string" && settings.marketplaceName.trim()
    ? settings.marketplaceName.trim()
    : "Huduma Market";
  const logoUrl = typeof settings.logoUrl === "string" ? settings.logoUrl.trim() : "";
  const bannerTitle = typeof settings.homeBannerTitle === "string" && settings.homeBannerTitle.trim()
    ? settings.homeBannerTitle.trim()
    : "";
  const bannerDescription = typeof settings.homeBannerDescription === "string" && settings.homeBannerDescription.trim()
    ? settings.homeBannerDescription.trim()
    : "";
  const sectionTitle = (key, fallback) => (
    homepageSections.find((section) => section.key === key)?.title || fallback
  );
  const renderBannerCta = (banner) => {
    const destination = safeBannerDestination(banner.destination);
    const content = <>{banner.buttonLabel}<ArrowRight size={17} /></>;
    if (/^https:\/\//i.test(destination)) {
      return <a className="public-signup-button public-banner-cta" href={destination} target="_blank" rel="noopener noreferrer">{content}</a>;
    }
    return <Link className="public-signup-button public-banner-cta" to={destination}>{content}</Link>;
  };
  const renderProductCards = (items) => (
    <div className="public-product-grid public-highlight-grid">
      {items.slice(0, 8).map((product) => (
        <article className="public-product-card" key={product._id}>
          <div className="public-product-media">
            {product.image
              ? <img src={mediaSource(product.image)} alt={product.name} loading="lazy" />
              : <div className="public-product-placeholder"><ShoppingBag size={31} /><span>{marketplaceName}</span></div>}
            {product.featured && <span className="public-product-badge"><Sparkles size={12} /> Featured</span>}
          </div>
          <div className="public-product-content">
            <span className="public-product-category">{product.listingType === "service" ? "Service" : "Goods"} · {product.category || "Marketplace"}</span>
            <h3>{product.name}</h3>
            <div className="public-product-bottom">
              <strong>{moneyText(productPrice(product))}</strong>
              {productPrice(product) < Number(product.price) && <del>{moneyText(product.price)}</del>}
              <span className={Number(product.stock || 0) > 0 ? "in-stock" : "out-of-stock"}>
                {Number(product.stock || 0) > 0 ? `${product.stock} available` : "Currently unavailable"}
              </span>
            </div>
            <Link to={authenticated ? "/dashboard" : "/login"} className="public-product-cta">
              {authenticated ? "Open workspace" : "Sign in to shop"} <ArrowRight size={15} />
            </Link>
          </div>
        </article>
      ))}
    </div>
  );
  const heroProducts = [...featuredProducts, ...newArrivals, ...catalog]
    .filter((product, index, products) => {
      const id = String(product?._id || product?.id || "");
      return id && products.findIndex((candidate) => (
        String(candidate?._id || candidate?.id || "") === id
      )) === index;
    })
    .slice(0, 3);
  const renderHeroVisual = () => (
    <div className={`public-hero-visual${heroProducts.length ? ` has-${heroProducts.length}-products` : " is-empty"}`} role="group" aria-label="Featured marketplace listings">
      {heroProducts.length ? heroProducts.map((product, productIndex) => (
        <article className={`public-hero-tile public-hero-tile-${productIndex + 1}`} key={product._id || product.id}>
          {product.image
            ? <img
              src={mediaSource(product.image)}
              alt=""
              loading={productIndex === 0 ? "eager" : "lazy"}
              decoding="async"
              fetchPriority={productIndex === 0 ? "high" : "auto"}
            />
            : <div className="public-hero-tile-placeholder" aria-hidden="true"><ShoppingBag size={38} /></div>}
          <div className="public-hero-tile-copy">
            <span>{product.category || "Marketplace listing"}</span>
            <strong>{product.name}</strong>
            <b>{moneyText(productPrice(product))}</b>
          </div>
        </article>
      )) : (
        <div className="public-hero-empty-art" aria-hidden="true">
          <span className="public-hero-empty-ring public-hero-empty-ring-one" />
          <span className="public-hero-empty-ring public-hero-empty-ring-two" />
          <ShoppingBag size={76} strokeWidth={1.1} />
        </div>
      )}
      {catalog.length > 0 && (
        <div className="public-hero-count" role="status" aria-label={`${catalog.length} live listings loaded`}>
          <span className="public-count-dot" />
          <span><strong>{catalog.length}</strong><small>live listings loaded</small></span>
        </div>
      )}
    </div>
  );

  const homepageSectionContent = {
    "trust-strip": (
      <section className="public-trust-strip" aria-label={sectionTitle("trust-strip", "Marketplace features")}>
        <div><PackageCheck size={20} /><span><strong>Availability you can see</strong><small>Live catalog and stock details</small></span></div>
        <div><ShieldCheck size={20} /><span><strong>Your orders, in one place</strong><small>Private order history and status updates</small></span></div>
        <div><LifeBuoy size={20} /><span><strong>Direct seller conversations</strong><small>Get answers before you order</small></span></div>
      </section>
    ),
    categories: (
      <section className="public-section public-categories-section" id="categories">
        <div className="public-section-heading">
          <div><span className="public-eyebrow">Explore your way</span><h2>{sectionTitle("categories", "Shop by category")}</h2></div>
          <a href="#public-catalog">View all listings <ArrowRight size={16} /></a>
        </div>
        {categories.length ? (
          <div className="public-category-grid">
            {categories.slice(0, 8).map((category, index) => (
              <button
                className={`public-category-card category-tone-${index % 4}`}
                key={category.name}
                onClick={() => selectCategory(category.name)}
                type="button"
              >
                {category.image ? <img src={mediaSource(category.image)} alt="" /> : <span className="public-category-icon"><ShoppingBag size={22} /></span>}
                <span><strong>{category.name}</strong><small>Explore listings</small></span>
                <ArrowUpRight size={16} />
              </button>
            ))}
          </div>
        ) : (
          <p className="public-muted">Marketplace categories will appear here when listings are available.</p>
        )}
      </section>
    ),
    "featured-products": featuredProducts.length ? (
      <section className="public-section" aria-labelledby="featured-products-heading">
        <div className="public-section-heading">
          <div><span className="public-eyebrow">Admin selected</span><h2 id="featured-products-heading">{sectionTitle("featured-products", "Featured products")}</h2></div>
          <span className="public-live-label"><Sparkles size={14} /> Featured listings</span>
        </div>
        {renderProductCards(featuredProducts)}
      </section>
    ) : null,
    "new-arrivals": newArrivals.length ? (
      <section className="public-section" aria-labelledby="new-arrivals-heading">
        <div className="public-section-heading">
          <div><span className="public-eyebrow">Recently published</span><h2 id="new-arrivals-heading">{sectionTitle("new-arrivals", "New arrivals")}</h2></div>
          <span className="public-live-label"><span className="public-count-dot" /> Latest listings</span>
        </div>
        {renderProductCards(newArrivals)}
      </section>
    ) : null,
    promotions: promotionalProducts.length ? (
      <section className="public-section" aria-labelledby="promotions-heading">
        <div className="public-section-heading">
          <div><span className="public-eyebrow">Real discounted listings</span><h2 id="promotions-heading">{sectionTitle("promotions", "Special deals")}</h2></div>
          <span className="public-live-label"><Sparkles size={14} /> Sale prices</span>
        </div>
        {renderProductCards(promotionalProducts)}
      </section>
    ) : null,
    catalog: (
      <section className="public-section public-catalog-section" id="public-catalog">
        <div className="public-section-heading">
          <div>
            <span className="public-eyebrow">{submittedQuery ? "Search results" : activeCategory || sectionTitle("catalog", "Handpicked from the catalog")}</span>
            <h2>{submittedQuery ? `Results for “${submittedQuery}”` : activeCategory || sectionTitle("catalog", "Explore the marketplace")}</h2>
          </div>
          <span className="public-live-label"><span className="public-count-dot" /> Live catalog</span>
        </div>
        {error && (
          <div className="public-error" role="alert">
            <span>{error}</span>
            <button type="button" onClick={() => loadCatalog(submittedQuery, activeCategory)}>Try again</button>
          </div>
        )}
        {loading ? (
          <div className="public-loading" role="status">Loading live marketplace listings…</div>
        ) : error && !catalog.length ? null : catalog.length ? (
          <>
            <div className="public-product-grid">
              {catalog.slice(0, 8).map((product) => (
                <article className="public-product-card" key={product._id}>
                  <div className="public-product-media">
                    {product.image
                      ? <img src={mediaSource(product.image)} alt={product.name} loading="lazy" />
                      : <div className="public-product-placeholder"><ShoppingBag size={31} /><span>{marketplaceName}</span></div>}
                    {product.featured && <span className="public-product-badge"><Sparkles size={12} /> Featured</span>}
                  </div>
                  <div className="public-product-content">
                    <span className="public-product-category">{product.listingType === "service" ? "Service" : "Goods"} · {product.category || "Marketplace"}</span>
                    <h3>{product.name}</h3>
                    <p>{product.description || "A listing from the Huduma marketplace."}</p>
                    <div className="public-rating" aria-label={`${Number(product.ratingAverage || 0).toFixed(1)} out of 5 stars`}>
                      <span aria-hidden="true">{[1, 2, 3, 4, 5].map((star) =>
                        <Star key={star} size={14} fill={star <= Math.round(Number(product.ratingAverage || 0)) ? "currentColor" : "none"} />
                      )}</span>
                      <strong>{Number(product.ratingAverage || 0).toFixed(1)}</strong>
                      <small>({Number(product.ratingCount || 0)} reviews)</small>
                    </div>
                    <div className="public-product-bottom">
                      <strong>{moneyText(productPrice(product))}</strong>
                      {productPrice(product) < Number(product.price) && <del>{moneyText(product.price)}</del>}
                      {product.variants?.length > 0 && (
                        <small>
                          Options: {product.variants.slice(0, 4).map((variant) =>
                            `${variant.name} (${variant.stock})`
                          ).join(' · ')}
                        </small>
                      )}
                      <span className={Number(product.stock || 0) > 0 ? "in-stock" : "out-of-stock"}>
                        {Number(product.stock || 0) > 0 ? `${product.stock} available` : "Currently unavailable"}
                      </span>
                    </div>
                    <Link to={authenticated ? "/dashboard" : "/login"} className="public-product-cta">
                      {authenticated ? "Open workspace" : "Sign in to shop"} <ArrowRight size={15} />
                    </Link>
                  </div>
                </article>
              ))}
            </div>
            {catalog.length > 8 && (
              <div className="public-catalog-more">
                <Link to="/register">Create an account to explore the full marketplace <ArrowRight size={16} /></Link>
              </div>
            )}
          </>
        ) : (
          <div className="public-empty">
            <ShoppingBag size={28} />
            <strong>{submittedQuery ? "No listings matched your search" : "New listings are on the way"}</strong>
            <span>{submittedQuery ? "Try a different product name or category." : "Check back soon to discover products and services."}</span>
          </div>
        )}
      </section>
    ),
    "featured-callout": featuredProducts.length ? (
      <section className="public-promo">
        <div className="public-promo-icon"><Heart size={25} /></div>
        <div><span className="public-eyebrow">Picked for discovery</span><h2>{sectionTitle("featured-callout", "Explore the latest featured listings")}</h2><p>Huduma-listed highlights from the live catalog. Sign in to save favorites, message sellers, and submit an order request.</p></div>
        <Link to={authenticated ? "/buyer" : "/register"}>{authenticated ? "Open your dashboard" : "Join Huduma"} <ArrowRight size={17} /></Link>
      </section>
    ) : null,
    "why-huduma": (
      <section className="public-why-section" id="why-huduma">
        <div className="public-section-heading">
          <div><span className="public-eyebrow">Shopping, made clearer</span><h2>{sectionTitle("why-huduma", "A marketplace designed around you")}</h2></div>
        </div>
        <div className="public-why-grid">
          <article><span>01</span><ShoppingBag size={21} /><h3>Discover confidently</h3><p>Browse real listings with clear prices, categories, and availability.</p></article>
          <article><span>02</span><Heart size={21} /><h3>Keep what you love</h3><p>Save products to a personal wishlist and return to them anytime.</p></article>
          <article><span>03</span><ShieldCheck size={21} /><h3>Stay in control</h3><p>Track order progress and manage your account from a private workspace.</p></article>
        </div>
      </section>
    ),
    "final-cta": (
      <section className="public-final-cta">
        <span className="public-eyebrow"><Zap size={13} /> Your next discovery is waiting</span>
        <h2>{sectionTitle("final-cta", "Make room for something great.")}</h2>
        <p>Join Huduma Market to save favorites, connect with sellers, and manage your purchases.</p>
        <div>
          <Link to={authenticated ? "/dashboard" : "/register"} className="public-signup-button">{authenticated ? "Go to my workspace" : "Create your free account"} <ArrowRight size={16} /></Link>
          {!authenticated && <Link to="/login" className="public-secondary-cta">Already have an account? Log in</Link>}
        </div>
      </section>
    ),
  };
  const renderedHomepageSections = homepageSections
    .map((section) => {
      const content = homepageSectionContent[section.key];
      return content ? cloneElement(content, { key: section.key }) : null;
    })
    .filter(Boolean);

  return (
    <main className="public-market">
      <header className="public-header">
        <a className="public-brand" href="#home" aria-label={`${marketplaceName} home`}>
          <span className="public-brand-mark">
            {logoUrl && failedLogoUrl !== logoUrl
              ? <img src={mediaSource(logoUrl)} alt="" onError={() => setFailedLogoUrl(logoUrl)} />
              : <Zap size={19} fill="currentColor" />}
          </span>
          <span>{marketplaceName}</span>
        </a>
        <nav className="public-nav" aria-label="Main navigation">
          <a href="#public-catalog">Explore</a>
          <a href="#categories">Categories</a>
          <a href="#why-huduma">Why Huduma</a>
        </nav>
        <div className="public-header-actions">
          {authenticated && <Link className="public-login-link" to="/dashboard">My workspace</Link>}
          {!authenticated && <Link className="public-login-link" to="/login">Log in</Link>}
          <Link className="public-login-link" to="/seller-portal">Seller Portal</Link>
          <Link className="public-signup-button" to={authenticated ? "/dashboard" : "/register"}>
            {authenticated ? "Open dashboard" : "Create account"}
            <ArrowUpRight size={16} />
          </Link>
        </div>
        <button
          ref={menuButtonRef}
          type="button"
          className="public-menu-toggle"
          aria-label={mobileMenuOpen ? "Close marketplace navigation" : "Open marketplace navigation"}
          aria-expanded={mobileMenuOpen}
          aria-controls="public-mobile-navigation"
          onClick={mobileMenuOpen ? closeMobileMenu : openMobileMenu}
        >
          {mobileMenuOpen ? <X size={21} /> : <Menu size={21} />}
        </button>
      </header>

      {mobileMenuMounted && (
        <div
          className={`public-drawer-backdrop${mobileMenuOpen ? " is-open" : ""}`}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeMobileMenu();
          }}
          aria-hidden={!mobileMenuOpen}
        >
          <nav
            ref={menuDrawerRef}
            id="public-mobile-navigation"
            className={`public-mobile-drawer${mobileMenuOpen ? " is-open" : ""}`}
            aria-label="Marketplace navigation"
            aria-modal="true"
            role="dialog"
          >
            <div className="public-drawer-heading">
              <div>
                <span className="public-drawer-kicker">HUDUMA MARKETPLACE</span>
                <strong>Explore Huduma</strong>
              </div>
              <button
                ref={menuCloseRef}
                type="button"
                className="public-drawer-close"
                aria-label="Close marketplace navigation"
                onClick={closeMobileMenu}
              >
                <X size={20} />
              </button>
            </div>
            <div className="public-drawer-links">
              <a href="#home" onClick={closeMobileMenu}><Home size={18} />Home</a>
              <a href="#public-catalog" onClick={closeMobileMenu}><ShoppingBag size={18} />Shop Products</a>
              <a href="#categories" onClick={closeMobileMenu}><Grid2X2 size={18} />All Categories</a>
              <a href="#public-catalog" onClick={closeMobileMenu}><Building2 size={18} />Stores &amp; Supermarkets</a>
              <a href="#public-catalog" onClick={closeMobileMenu}><UsersRound size={18} />Trade Partners</a>
              <span className="public-drawer-divider" />
              <Link to={authenticated ? "/buyer?view=wishlist" : "/login"} onClick={closeMobileMenu}><Heart size={18} />Wishlist</Link>
              <Link to={authenticated ? "/buyer?view=cart" : "/login"} onClick={closeMobileMenu}><ShoppingCart size={18} />My Shopping Cart</Link>
              <Link to={authenticated ? "/dashboard" : "/login"} onClick={closeMobileMenu}><CircleUserRound size={18} />My Account</Link>
              <span className="public-drawer-divider" />
              <Link className="public-drawer-seller-link" to="/seller-portal" onClick={closeMobileMenu}>
                <Store size={18} />
                <span><strong>Seller Portal</strong><small>Business Sellers &amp; Trade Partners</small></span>
                <ArrowUpRight size={16} />
              </Link>
              <Link className="public-drawer-apply-link" to="/seller-portal" onClick={closeMobileMenu}>
                Become a Seller / Trade Partner <ArrowRight size={16} />
              </Link>
              <div className="public-drawer-auth">
                {authenticated
                  ? <Link to="/dashboard" onClick={closeMobileMenu}>Open my workspace <ArrowRight size={16} /></Link>
                  : <><Link to="/login" onClick={closeMobileMenu}>Log in</Link><Link to="/register" onClick={closeMobileMenu}>Create account <ArrowRight size={16} /></Link></>}
              </div>
            </div>
          </nav>
        </div>
      )}

      {enabledBanners.length ? enabledBanners.map((banner, index) => (
        <section className="public-hero public-managed-hero" id={index === 0 ? "home" : undefined} key={banner._id}>
          <div className="public-managed-hero-media" aria-hidden="true">
            <img src={mediaSource(banner.imageUrl)} alt="" />
          </div>
          <div className="public-hero-glow" aria-hidden="true" />
          <div className="public-hero-copy">
            <span className="public-eyebrow"><Sparkles size={14} /> {marketplaceName}</span>
            <h1>{banner.title}</h1>
            {banner.description && <p>{banner.description}</p>}
            <form className="public-search" onSubmit={submitSearch} role="search">
              <Search size={20} aria-hidden="true" />
              <label className="sr-only" htmlFor="public-market-search">Search products and services</label>
              <input
                id="public-market-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="What are you looking for?"
              />
              <button type="submit">Search <ArrowRight size={17} /></button>
            </form>
            <div className="public-managed-hero-actions">
              {renderBannerCta(banner)}
              <a className="public-hero-browse-link" href="#categories">Browse categories <ArrowDown size={14} /></a>
            </div>
          </div>
          {renderHeroVisual()}
        </section>
      )) : (
        <section className="public-hero" id="home">
          <div className="public-hero-glow" aria-hidden="true" />
          <div className="public-hero-copy">
            <span className="public-eyebrow"><Sparkles size={14} /> A smarter way to shop local</span>
            <h1>{bannerTitle || <>Find your next<br /><span>great discovery.</span></>}</h1>
            <p>
              {bannerDescription ||
                "Discover goods and services from the Huduma marketplace, connect with sellers, and keep every order in one place."}
            </p>
            <form className="public-search" onSubmit={submitSearch} role="search">
              <Search size={20} aria-hidden="true" />
              <label className="sr-only" htmlFor="public-market-search">Search products and services</label>
              <input
                id="public-market-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="What are you looking for?"
              />
              <button type="submit">Search <ArrowRight size={17} /></button>
            </form>
            <div className="public-hero-links">
              <a href="#categories">Browse categories <ArrowDown size={14} /></a>
              <span>Goods and services, all in one place</span>
            </div>
          </div>

          {renderHeroVisual()}
        </section>
      )}

      {settings.announcement && (
        <div className="public-announcement" role="status">
          <Sparkles size={17} /> {settings.announcement}
        </div>
      )}

      <div className="public-home-sections">
        {renderedHomepageSections}
      </div>

      <footer className="public-footer">
        <a className="public-brand" href="#home" aria-label={`${marketplaceName} home`}>
          <span className="public-brand-mark">
            {logoUrl && failedLogoUrl !== logoUrl
              ? <img src={mediaSource(logoUrl)} alt="" onError={() => setFailedLogoUrl(logoUrl)} />
              : <Zap size={17} fill="currentColor" />}
          </span>
          <span>{marketplaceName}</span>
        </a>
        <span>Discover local goods and services with Huduma Market.</span>
        <nav aria-label="Footer navigation"><a href="#public-catalog">Explore</a><a href="#categories">Categories</a><Link to="/login">Log in</Link><Link to="/register">Create account</Link></nav>
        <small>© {new Date().getFullYear()} Huduma Market</small>
      </footer>
    </main>
  );
}
