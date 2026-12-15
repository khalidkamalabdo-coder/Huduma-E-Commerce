import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { BACKEND_URL, cacheAuthenticatedUser, clearAuthenticatedTab, clearLegacyAuthTokens, normalizeMarketplaceRole, secureFetch } from "../Auth/authApi";
import { buyerService } from "../services/buyerService";
import { sellerService } from "../services/sellerService";
import OrderPaymentModal from "../payment/OrderPaymentModal";
import MyProducts from "./Seller/MyProducts";
import MyAccountView from "./Buyer/MyAccountView";
import HelpSupportView from "./Buyer/HelpSupportView";
import {
  Search,
  Bell,
  Image as ImageIcon,
  Heart,
  MessageCircle,
  Send,
  MoreHorizontal,
  Globe2,
  Home,
  Package,
  Users,
  Inbox as InboxIcon,
  Plus,
  X,
  Check,
  Pencil,
  LogOut,
  Trash2,
  Bookmark,
  Share2,
  Download,
  UserPlus,
  MessageSquare,
  RefreshCw,
  Camera,
  User,
  Save,
  ArrowLeft,
  Moon,
  Sun,
  Zap,
  Store,
  ShoppingBag,
  ShoppingCart,
  Layers,
  Grid2X2,
  Tag,
  ArrowRight,
  Menu,
  LifeBuoy,
  MapPin,
  KeyRound,
  Star,
  Minus,
  ShieldCheck,
} from "lucide-react";

/*
===========================================================
HUDUMA FUTURISTIC E-COMMERCE COMMUNITY NEXUS
===========================================================

Expected backend API:
  GET    /feed?limit=20&cursor=...
  POST   /posts                         multipart/form-data
  DELETE /posts/:id
  POST   /posts/:id/like                { liked: boolean }
  GET    /posts/:id/comments
  POST   /posts/:id/comments            { content: string }
  POST   /posts/:id/save                { saved: boolean }
  PATCH  /users/me                      multipart/form-data
  GET    /users                          { users: [...] }
  GET    /conversations
  POST   /conversations                 { participantId }
  GET    /conversations/:id/messages
  POST   /conversations/:id/messages    { content }
  GET    /notifications?limit=30
  PATCH  /notifications/read-all
*/

const STORAGE = {
  USER: "carebox_user",
  POSTS: "carebox_posts_cache",
  SAVED: "carebox_saved_posts",
  SEARCHES: "carebox_recent_searches",
  LOCAL_POSTS: "carebox_local_posts",
  THEME: "carebox_theme",
};

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const POST_TEXT_LIMIT = 5000;
const POST_TITLE_LIMIT = 160;
const fallbackCheckoutRequestIds = new Map();

/* =========================================================
   HELPERS
   ========================================================= */

const readJSON = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

const writeJSON = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage fail-safe
  }
};

const idOf = (item) =>
  item?.id || item?._id || item?.userId || item?.user?.id || "";

const userEmailLocalPart = (email = "") =>
  String(email).split("@")[0].trim();

const accountTypeLabel = (role) => {
  if (role === "admin") return "Administrator account";
  if (role === "seller") return "Seller account";
  return "Buyer account";
};

const makeUsernameFromEmail = (email = "") => {
  const local = userEmailLocalPart(email)
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "")
    .replace(/^[._-]+|[._-]+$/g, "");

  return local || "user";
};

const firstEmailLetter = (email = "") =>
  String(email).trim().charAt(0).toUpperCase() || "U";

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

const orderPayableTotal = (order) => (
  Number(order?.unitPrice || 0) * Number(order?.quantity || 0) +
  Number(order?.shippingFee || 0) -
  Number(order?.discountAmount || 0)
);

const availableStockFor = (product, variantId) => {
  if (!product?.variants?.length) return Number(product?.stock || 0);
  const variant = product.variants.find((item) => String(idOf(item)) === String(variantId || ""));
  return Number(variant?.stock || 0);
};

const createCheckoutRequestId = () => {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  if (globalThis.crypto?.getRandomValues) {
    const values = new Uint32Array(4);
    globalThis.crypto.getRandomValues(values);
    return Array.from(values, (value) => value.toString(16)).join("-");
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
};

const checkoutRequestIdFor = (fingerprint) => {
  const storageKey = `carebox_checkout_request_${fingerprint}`;
  try {
    const stored = sessionStorage.getItem(storageKey);
    if (stored) return stored;
    const fallback = fallbackCheckoutRequestIds.get(fingerprint);
    if (fallback) return fallback;
    const requestId = createCheckoutRequestId();
    fallbackCheckoutRequestIds.set(fingerprint, requestId);
    sessionStorage.setItem(storageKey, requestId);
    return requestId;
  } catch {
    const fallback = fallbackCheckoutRequestIds.get(fingerprint);
    if (fallback) return fallback;
    const requestId = createCheckoutRequestId();
    fallbackCheckoutRequestIds.set(fingerprint, requestId);
    return requestId;
  }
};

const clearCheckoutRequestId = (fingerprint) => {
  fallbackCheckoutRequestIds.delete(fingerprint);
  try {
    sessionStorage.removeItem(`carebox_checkout_request_${fingerprint}`);
  } catch {
    // The successful order is already persisted on the server.
  }
};

const normalizeUser = (raw) => {
  if (!raw) return null;

  const email = raw.email || "";
  const generatedUsername = makeUsernameFromEmail(email);
  const username =
    String(raw.username || "").trim() || generatedUsername;

  const name =
    String(raw.name || "").trim() ||
    String(raw.fullName || "").trim() ||
    username;

  return {
    ...raw,
    id: raw.id || raw._id,
    _id: raw._id || raw.id,
    email,
    name,
    username,
    role: normalizeMarketplaceRole(raw.role) || "buyer",
    bio: raw.bio || "",
    avatar:
      raw.avatar ||
      raw.profilePicture ||
      raw.photoURL ||
      raw.image ||
      "",
    avatarLetter: firstEmailLetter(email),
    settings: raw.settings || {},
  };
};

const initialsFor = (user) => {
  if (user?.avatarLetter) return user.avatarLetter;

  const value =
    user?.email ||
    user?.username ||
    user?.name ||
    "U";

  return String(value).trim().charAt(0).toUpperCase() || "U";
};

const normalizePost = (raw) => {
  if (!raw) return null;

  const author = normalizeUser(
    raw.author ||
      raw.artist ||
      raw.owner ||
      raw.user ||
      {}
  );

  return {
    ...raw,
    id: raw.id || raw._id || `local-${Date.now()}-${Math.random()}`,
    _id: raw._id || raw.id,
    title: raw.title || "",
    description: raw.description || raw.content || "",
    image:
      raw.image ||
      raw.imageUrl ||
      raw.imageUrls?.optimized ||
      raw.imageUrls?.fullsize ||
      raw.mediaUrls?.optimized ||
      raw.mediaUrls?.fullsize ||
      "",
    attachment:
      raw.attachment ||
      raw.fileUrl ||
      raw.attachmentUrl ||
      "",
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    likeCount: Number(raw.likeCount || raw.likesCount || 0),
    commentCount: Number(raw.commentCount || raw.commentsCount || 0),
    shareCount: Number(raw.shareCount || 0),
    liked: Boolean(raw.liked || raw.likedByMe),
    saved: Boolean(raw.saved || raw.savedByMe),
    createdAt: raw.createdAt || new Date().toISOString(),
    author,
  };
};

const timeAgo = (date) => {
  if (!date) return "Just now";

  const value = new Date(date).getTime();
  if (Number.isNaN(value)) return "Just now";

  const diff = Math.max(0, Date.now() - value);
  const seconds = Math.floor(diff / 1000);

  if (seconds < 60) return "Just now";

  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;

  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks}w ago`;

  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;

  return `${Math.floor(days / 365)}y ago`;
};

const isSameUser = (a, b) => {
  const aid = String(a?.id || a?._id || "");
  const bid = String(b?.id || b?._id || "");

  if (aid && bid && aid === bid) return true;

  return (
    String(a?.email || "").toLowerCase() ===
      String(b?.email || "").toLowerCase() &&
    Boolean(a?.email)
  );
};

/* =========================================================
   API
   ========================================================= */

const api = async (endpoint, options = {}) => {
  const headers = {
    ...(options.body instanceof FormData
      ? {}
      : { "Content-Type": "application/json" }),
    ...(options.headers || {}),
  };

  const response = await secureFetch(`/api${endpoint}`, {
    ...options,
    headers,
  });

  let data = {};
  try {
    data = await response.json();
  } catch {
    // Empty response handling
  }

  if (!response.ok) {
    throw new Error(
      data?.message ||
        data?.error ||
        `Request failed (${response.status})`
    );
  }

  return data;
};

const extractArray = (data, keys = ["data"]) => {
  for (const key of keys) {
    if (Array.isArray(data?.[key])) return data[key];
  }

  if (Array.isArray(data)) return data;

  return [];
};

/* =========================================================
   AVATAR
   ========================================================= */

function UserAvatar({
  user,
  size = 40,
  className = "",
}) {
  const normalized = normalizeUser(user);

  if (normalized?.avatar) {
    return (
      <img
        src={normalized.avatar}
        alt=""
        className={`avatar ${className}`}
        style={{ width: size, height: size }}
      />
    );
  }

  return (
    <div
      className={`avatar avatar-letter ${className}`}
      style={{
        width: size,
        height: size,
        fontSize: Math.max(12, size * 0.38),
      }}
      aria-label={`Profile avatar for ${
        normalized?.email || "user"
      }`}
    >
      {initialsFor(normalized)}
    </div>
  );
}

/* =========================================================
   MARKETPLACE WORKSPACE
   ========================================================= */

export default function MarketplaceDashboard() {
  const navigate = useNavigate();
  const location = useLocation();

  const [user, setUser] = useState(() =>
    normalizeUser(
      readJSON(STORAGE.USER, readJSON("user_data", null))
    )
  );
  const isBuyerWorkspace = user?.role === "buyer" ||
    (user?.role === "seller" && location.pathname.startsWith("/buyer"));
  const isSellerWorkspace = user?.role === "seller" && !isBuyerWorkspace;
  const workspaceUser = useMemo(() => user
    ? { ...user, role: isBuyerWorkspace ? "buyer" : user.role }
    : user, [isBuyerWorkspace, user]);
  const accountStorageId = user?.id || user?._id || "account";
  const cartStorageKey = `carebox_cart_${accountStorageId}`;
  const compareStorageKey = `carebox_compare_${accountStorageId}`;
  const [cartItems, setCartItems] = useState(() => {
    const saved = readJSON(cartStorageKey, []);
    return Array.isArray(saved) ? saved : [];
  });
  const [compareProductIds, setCompareProductIds] = useState(() => {
    const saved = readJSON(compareStorageKey, []);
    return Array.isArray(saved) ? saved : [];
  });

  const [theme, setTheme] = useState(() => {
    return localStorage.getItem(STORAGE.THEME) || "dark";
  });

  const toggleTheme = () => {
    const nextTheme = theme === "dark" ? "light" : "dark";
    setTheme(nextTheme);
    localStorage.setItem(STORAGE.THEME, nextTheme);
  };

  const [activeView, setActiveView] = useState(() => {
    const requestedView = new URLSearchParams(window.location.search).get("view");
    return (isBuyerWorkspace && ["wishlist", "cart"].includes(requestedView)) ||
      (isSellerWorkspace && requestedView === "my-products")
      ? requestedView
      : "home";
  });
  const previousWorkspaceRef = useRef(isBuyerWorkspace);
  useEffect(() => {
    if (previousWorkspaceRef.current !== isBuyerWorkspace) {
      setActiveView("home");
      previousWorkspaceRef.current = isBuyerWorkspace;
    }
  }, [isBuyerWorkspace]);
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [focusedProduct, setFocusedProduct] = useState(null);
  const [showProfile, setShowProfile] = useState(false);
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const profileTriggerRef = useRef(null);
  const profileDropdownRef = useRef(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [showCreatePost, setShowCreatePost] = useState(false);
  const [createPostTags, setCreatePostTags] = useState("");
  const communityCategory = "All Listings";
  const [toast, setToast] = useState("");

  useEffect(() => {
    if (!showMobileMenu) return undefined;

    const closeOnEscape = (event) => {
      if (event.key === "Escape") setShowMobileMenu(false);
    };

    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [showMobileMenu]);

  useEffect(() => {
    if (!showProfile) return undefined;

    const closeOnOutsideClick = (event) => {
      if (
        !profileTriggerRef.current?.contains(event.target) &&
        !profileDropdownRef.current?.contains(event.target)
      ) {
        setShowProfile(false);
      }
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") {
        setShowProfile(false);
        profileTriggerRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", closeOnOutsideClick);
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [showProfile]);

  const notify = useCallback((message) => {
    setToast(message);
    window.clearTimeout(window.__careboxToastTimer);
    window.__careboxToastTimer = window.setTimeout(() => {
      setToast("");
    }, 2800);
  }, []);

  const updateUser = useCallback((updated) => {
    const normalized = normalizeUser(updated);
    if (!normalized) return;
    setUser(normalized);
    writeJSON(STORAGE.USER, normalized);
  }, []);

  useEffect(() => {
    let active = true;
    const refreshAccount = async () => {
      try {
        const response = await secureFetch("/api/auth/me");
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          if (response.status !== 401) {
            notify(data.message || "Unable to refresh your account permissions.");
          }
          return;
        }
        const refreshedUser = cacheAuthenticatedUser(data.user);
        if (!active || !refreshedUser) return;
        updateUser(refreshedUser);
        if (refreshedUser.role !== "seller" && location.pathname.startsWith("/seller")) {
          navigate("/buyer", { replace: true });
        }
      } catch (error) {
        if (active) notify(error.message || "Unable to refresh your account permissions.");
      }
    };
    const refreshIfActive = () => { void refreshAccount(); };
    refreshIfActive();
    const interval = window.setInterval(refreshIfActive, 30_000);
    window.addEventListener("focus", refreshIfActive);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshIfActive);
    };
  }, [location.pathname, navigate, notify, updateUser]);

  const updateCart = useCallback((nextItems) => {
    setCartItems((current) => {
      const updated = typeof nextItems === "function" ? nextItems(current) : nextItems;
      writeJSON(cartStorageKey, updated);
      return updated;
    });
  }, [cartStorageKey]);

  const updateCompare = useCallback((nextIds) => {
    setCompareProductIds((current) => {
      const updated = typeof nextIds === "function" ? nextIds(current) : nextIds;
      writeJSON(compareStorageKey, updated);
      return updated;
    });
  }, [compareStorageKey]);

  const addToCart = (product, quantity = 1, variantId = null) => {
    const productId = idOf(product);
    const existing = cartItems.find((item) =>
      String(idOf(item.product)) === String(productId) &&
      String(item.variantId || '') === String(variantId || '')
    );
    const nextQuantity = Number(existing?.quantity || 0) + Number(quantity);
    if (!Number.isInteger(nextQuantity) || nextQuantity < 1 ||
      nextQuantity > availableStockFor(product, variantId)) {
      notify("That quantity exceeds the available stock.");
      return;
    }
    updateCart((items) => {
      const withoutProduct = items.filter((item) =>
        String(idOf(item.product)) !== String(productId) ||
        String(item.variantId || '') !== String(variantId || '')
      );
      return [...withoutProduct, {
        product,
        ...(variantId ? { variantId } : {}),
        quantity: nextQuantity,
      }];
    });
    notify("Added to your shopping cart");
  };

  const toggleCompare = (product) => {
    const productId = idOf(product);
    const exists = compareProductIds.some((id) => String(id) === String(productId));
    if (!exists && compareProductIds.length >= 4) {
      notify("Compare up to four products at a time.");
      return;
    }
    updateCompare((ids) => exists
      ? ids.filter((id) => String(id) !== String(productId))
      : [...ids, productId]);
  };

  const logout = async () => {
    try {
      await secureFetch("/api/auth/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
    } finally {
      clearAuthenticatedTab();
      clearLegacyAuthTokens();
      localStorage.removeItem(STORAGE.USER);
      localStorage.removeItem("user_data");
      setUser(null);
      navigate("/login");
    }
  };

  const go = (view) => {
    if (view !== "products") setFocusedProduct(null);
    if (view !== "categories") setSelectedCategory("All");
    setActiveView(view);
    setShowProfile(false);
    setShowMobileMenu(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const selectCategory = (category) => {
    setSelectedCategory(category);
    go("categories");
  };

  const openProduct = (product) => {
    setSelectedCategory("All");
    setFocusedProduct(product);
    go("products");
  };

  const openBannerDestination = (banner) => {
    const destination = String(banner?.destination || "").trim();
    if (destination.startsWith("/") && !destination.startsWith("//")) {
      navigate(destination);
      return;
    }
    try {
      const url = new URL(destination);
      if (url.protocol === "https:") {
        window.open(url.toString(), "_blank", "noopener,noreferrer");
        return;
      }
    } catch {
      // Fall back to the catalog when a banner destination is not a valid URL.
    }
    go("products");
  };

  const openCreatePost = (tags = "") => {
    setCreatePostTags(tags);
    setShowCreatePost(true);
  };

  return (
    <>
      <style>{styles}</style>

      <div className={`app-shell ${isBuyerWorkspace ? "buyer-experience" : ""} ${theme === "dark" ? "theme-dark" : "theme-light"}`}>
        <header className="topbar">
          <button
            className="brand"
            onClick={() => go(isBuyerWorkspace ? "home" : "community")}
            aria-label="Huduma Quantum Market home"
          >
            <span className="brand-mark"><Zap size={18} /></span>
            <span>Huduma Quantum Market</span>
          </button>

          <div className="desktop-search">
            <Search size={17} />
            <input
              aria-label="Search marketplace"
              placeholder={isBuyerWorkspace
                ? "Search products, brands & categories..."
                : "Search products, buyers, sellers..."}
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  const value = e.currentTarget.value.trim();
                  if (value) {
                    setSearchQuery(value);
                    go("search");
                  }
                }
              }}
            />
          </div>

          <div className="top-actions">
            {user?.role === "seller" && (
              <button
                type="button"
                className="seller-portal-top-link"
                onClick={() => navigate(isBuyerWorkspace ? "/seller" : "/buyer")}
                aria-label={isBuyerWorkspace ? "Open Seller Dashboard" : "Switch to Buyer Dashboard"}
                title={isBuyerWorkspace ? "Seller Dashboard" : "Buyer Dashboard"}
              >
                <Store size={16} />
                <span>{isBuyerWorkspace ? "Seller Dashboard" : "Buyer Dashboard"}</span>
              </button>
            )}
            {user?.role === "buyer" && (
              <button
                type="button"
                className="seller-portal-top-link"
                onClick={() => navigate("/seller-portal")}
                aria-label="Open Seller Portal"
                title="Seller Portal"
              >
                <Store size={16} />
                <span>Seller Portal</span>
              </button>
            )}
            <button
              className="top-icon theme-toggle-btn"
              onClick={toggleTheme}
              type="button"
              aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
              title={`Switch to ${theme === "dark" ? "Light" : "Dark"} Mode`}
            >
              {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            </button>

            <button
              className="top-icon mobile-search-button"
              onClick={() => go("search")}
              aria-label="Search"
            >
              <Search size={20} />
            </button>

            <button
              className="top-icon notifications-button"
              onClick={() => go("notifications")}
              type="button"
              aria-label="Notifications"
            >
              <Bell size={20} />
            </button>

            <button
              className="top-icon mobile-menu-button"
              onClick={() => setShowMobileMenu((value) => !value)}
              aria-label={showMobileMenu ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={showMobileMenu}
              aria-controls="marketplace-navigation-menu"
            >
              {showMobileMenu ? <X size={20} /> : <Menu size={20} />}
            </button>

            <button
              className="profile-trigger"
              ref={profileTriggerRef}
              onClick={() =>
                setShowProfile((value) => !value)
              }
              aria-label="Open profile menu"
              aria-expanded={showProfile}
              aria-controls={showProfile ? "buyer-account-menu" : undefined}
            >
              <UserAvatar user={user} size={35} />
            </button>
          </div>
        </header>

        <aside
          className="desktop-sidebar"
          aria-label={isBuyerWorkspace ? "Buyer shopping navigation" : "Marketplace workspace"}
        >
          <button
            className="sidebar-brand"
            onClick={() => go(isBuyerWorkspace ? "home" : "community")}
            aria-label="Huduma Quantum Market home"
          >
            <span className="brand-mark"><Zap size={18} /></span>
            <span>
              <strong>HUDUMA</strong>
              <small>QUANTUM MARKET</small>
            </span>
          </button>

          <div className="sidebar-section-label">WORKSPACE</div>
          <nav className="sidebar-navigation" aria-label="Main navigation">
            {isBuyerWorkspace ? (
              <BuyerNavigation
                activeView={activeView}
                cartCount={cartItems.reduce((sum, item) => sum + Number(item.quantity || 0), 0)}
                onNavigate={go}
              />
            ) : (
              <>
                <NavItem active={activeView === "home"} icon={<Home size={18} />} label="Home" onClick={() => go("home")} />
                <NavItem active={activeView === "products"} icon={<Package size={18} />} label="Products" onClick={() => go("products")} />
                {isSellerWorkspace && <NavItem active={activeView === "my-products"} icon={<Store size={18} />} label="My Products" onClick={() => go("my-products")} />}
                <NavItem active={activeView === "orders"} icon={<ShoppingBag size={18} />} label="Orders" onClick={() => go("orders")} />
                <NavItem active={activeView === "community"} icon={<Users size={18} />} label="Community" onClick={() => go("community")} />
                <NavItem active={activeView === "inbox"} icon={<InboxIcon size={18} />} label="Inbox" onClick={() => go("inbox")} />
                <NavItem active={activeView === "notifications"} icon={<Bell size={18} />} label="Notifications" onClick={() => go("notifications")} />
                <NavItem active={activeView === "search"} icon={<Search size={18} />} label="Discover" onClick={() => go("search")} />
                <NavItem active={false} icon={<LifeBuoy size={18} />} label="Agent" onClick={() => navigate("/chat")} />
              </>
            )}
          </nav>

          {!isBuyerWorkspace && (
            <button
              className="sidebar-create-button"
              onClick={() => openCreatePost()}
            >
              <Plus size={18} />
              Share a community update
            </button>
          )}

          {!isBuyerWorkspace && (
            <div className="sidebar-bottom">
              <div className="sidebar-section-label">YOUR ACCOUNT</div>
              <NavItem
                active={activeView === "profile"}
                icon={<User size={18} />}
                label="My profile"
                onClick={() => go("profile")}
              />
              <NavItem
                active={activeView === "settings"}
                icon={<Pencil size={18} />}
                label="Settings"
                onClick={() => go("settings")}
              />
              <div className="sidebar-user">
                <UserAvatar user={user} size={38} />
                <div className="sidebar-user-details">
                  <strong>{user?.name || user?.username || "Huduma Member"}</strong>
                  <span>{accountTypeLabel(user?.role)}</span>
                </div>
                <button
                  className="sidebar-logout"
                  onClick={logout}
                  aria-label="Log out"
                  title="Log out"
                >
                  <LogOut size={17} />
                </button>
              </div>
            </div>
          )}
        </aside>

        {showMobileMenu && (
          <div
            className="mobile-menu-backdrop"
            onClick={() => setShowMobileMenu(false)}
          >
            <nav
              className="mobile-menu"
              id="marketplace-navigation-menu"
              aria-label={isBuyerWorkspace ? "Buyer shopping navigation" : "Marketplace navigation"}
              onClick={(event) => event.stopPropagation()}
            >
              {isBuyerWorkspace ? (
                <BuyerNavigation
                  activeView={activeView}
                  cartCount={cartItems.reduce((sum, item) => sum + Number(item.quantity || 0), 0)}
                  onNavigate={go}
                  iconSize={19}
                />
              ) : (
                <>
                  <NavItem active={activeView === "home"} icon={<Home size={19} />} label="Home" onClick={() => go("home")} />
                  <NavItem active={activeView === "products"} icon={<Package size={19} />} label="Products" onClick={() => go("products")} />
                  {isSellerWorkspace && <NavItem active={activeView === "my-products"} icon={<Store size={19} />} label="My Products" onClick={() => go("my-products")} />}
                  <NavItem active={activeView === "orders"} icon={<ShoppingBag size={19} />} label="Orders" onClick={() => go("orders")} />
                  <NavItem active={activeView === "community"} icon={<Users size={19} />} label="Community" onClick={() => go("community")} />
                  <NavItem active={activeView === "inbox"} icon={<InboxIcon size={19} />} label="Inbox" onClick={() => go("inbox")} />
                  <NavItem active={activeView === "notifications"} icon={<Bell size={19} />} label="Notifications" onClick={() => go("notifications")} />
                  <NavItem active={activeView === "search"} icon={<Search size={19} />} label="Search" onClick={() => go("search")} />
                  <NavItem
                    active={false}
                    icon={<LifeBuoy size={19} />}
                    label="Agent"
                    onClick={() => {
                      setShowMobileMenu(false);
                      navigate("/chat");
                    }}
                  />
                  <NavItem
                    active={false}
                    icon={theme === "dark" ? <Sun size={19} /> : <Moon size={19} />}
                    label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
                    onClick={toggleTheme}
                  />
                  <div className="mobile-menu-divider">YOUR ACCOUNT</div>
                  <NavItem active={activeView === "profile"} icon={<User size={19} />} label="Profile" onClick={() => go("profile")} />
                  <NavItem active={activeView === "settings"} icon={<Pencil size={19} />} label="Account settings" onClick={() => go("settings")} />
                </>
              )}
            </nav>
          </div>
        )}

        {showProfile && (
          <div
              className="profile-dropdown"
              id="buyer-account-menu"
              ref={profileDropdownRef}
              role="group"
              aria-label="Account options"
          >
            <div className="dropdown-user">
              <UserAvatar user={user} size={45} />
              <div>
                <strong>
                  {user?.name || user?.username || "Huduma Member"}
                </strong>
                <span>{accountTypeLabel(workspaceUser?.role)}</span>
              </div>
            </div>

            <button onClick={() => go(isBuyerWorkspace ? "account" : "profile")}>
              <User size={17} />
              {isBuyerWorkspace ? "My Account" : "Profile"}
            </button>

            {isBuyerWorkspace && (
              <>
                <button onClick={() => go("orders")}>
                  <ShoppingBag size={17} />
                  My orders
                </button>
                <button onClick={() => go("addresses")}>
                  <MapPin size={17} />
                  Delivery addresses
                </button>
              </>
            )}

            <button onClick={() => go("settings")}>
              <Pencil size={17} />
              Account settings
            </button>

            {isBuyerWorkspace && (
              <button
                onClick={() => go("support")}
              >
                <LifeBuoy size={17} />
                Help &amp; support
              </button>
            )}

            {user?.role === "seller" && (
              <button onClick={() => {
                setShowProfile(false);
                navigate(isBuyerWorkspace ? "/seller" : "/buyer");
              }}>
                <Store size={17} />
                {isBuyerWorkspace ? "Seller Dashboard" : "Buyer Dashboard"}
              </button>
            )}

            <button className="danger" onClick={logout}>
              <LogOut size={17} />
              Log out
            </button>
          </div>
        )}

        <main className="page">
          {(activeView === "community" || activeView === "offers") && (
            <CommunityView
              key={activeView}
              user={workspaceUser}
              notify={notify}
              onCreate={() => openCreatePost()}
              initialCategory={activeView === "offers" ? "Promotional" : communityCategory}
              buyerOffersOnly={isBuyerWorkspace && activeView === "offers"}
            />
          )}

          {activeView === "home" && (
            <HomeView
              user={workspaceUser}
              go={go}
              onSelectCategory={selectCategory}
              onAddToCart={addToCart}
              onOpenProduct={openProduct}
              onBannerAction={openBannerDestination}
            />
          )}

          {(activeView === "products" || activeView === "categories") && (
            <ProductsView
              key={activeView === "categories" ? `category-${selectedCategory}` : "products"}
              user={workspaceUser}
              notify={notify}
              go={go}
              onAddToCart={addToCart}
              compareProductIds={compareProductIds}
              onToggleCompare={toggleCompare}
              focusCategories={activeView === "categories"}
              initialCategory={selectedCategory}
              focusProduct={focusedProduct}
            />
          )}

          {activeView === "my-products" && isSellerWorkspace && <MyProducts />}

          {activeView === "wishlist" && isBuyerWorkspace && (
            <WishlistView
              notify={notify}
              go={go}
            />
          )}

          {activeView === "cart" && isBuyerWorkspace && (
            <CartView
              cartItems={cartItems}
              updateCart={updateCart}
              go={go}
              onCheckoutComplete={() => {
                updateCart([]);
                go("orders");
                notify("Your cart order request was submitted.");
              }}
              notify={notify}
            />
          )}

          {activeView === "compare" && isBuyerWorkspace && (
            <ComparisonView
              productIds={compareProductIds}
              onToggleCompare={toggleCompare}
              go={go}
            />
          )}

          {activeView === "addresses" && isBuyerWorkspace && (
            <AddressesView notify={notify} />
          )}

          {activeView === "account" && isBuyerWorkspace && (
            <MyAccountView
              user={workspaceUser}
              setUser={updateUser}
              onNavigate={go}
              onPasswordChanged={logout}
            />
          )}

          {activeView === "support" && isBuyerWorkspace && (
            <HelpSupportView
              onNavigate={go}
              onContactSupport={() => navigate("/chat")}
            />
          )}

          {activeView === "orders" && (
            <OrdersView
              user={workspaceUser}
              notify={notify}
            />
          )}

          {activeView === "inbox" && (
            <InboxView
              user={workspaceUser}
              notify={notify}
            />
          )}

          {activeView === "profile" && !isBuyerWorkspace && (
            <ProfileView
              user={workspaceUser}
              setUser={updateUser}
              notify={notify}
            />
          )}

          {activeView === "settings" && (
            <SettingsView
              user={workspaceUser}
              setUser={updateUser}
              notify={notify}
              logout={logout}
              theme={theme}
              toggleTheme={toggleTheme}
            />
          )}

          {activeView === "notifications" && (
            <NotificationsView
              notify={notify}
            />
          )}

          {activeView === "search" && (
            <SearchView
              notify={notify}
              query={searchQuery}
              setQuery={setSearchQuery}
              buyerMode={isBuyerWorkspace}
            />
          )}
        </main>

        <nav className="bottom-nav">
          {isBuyerWorkspace ? (
            <>
              <NavItem active={activeView === "home"} icon={<Home size={21} />} label="Home" onClick={() => go("home")} />
              <NavItem active={activeView === "products" || activeView === "categories"} icon={<Package size={21} />} label="Shop" onClick={() => go("products")} />
              <NavItem active={activeView === "wishlist"} icon={<Heart size={21} />} label="Wishlist" onClick={() => go("wishlist")} />
              <NavItem active={activeView === "cart"} icon={<ShoppingCart size={21} />} label="Cart" onClick={() => go("cart")} />
            </>
          ) : (
            <>
              <NavItem active={activeView === "home"} icon={<Home size={21} />} label="Home" onClick={() => go("home")} />
              <NavItem active={activeView === "products"} icon={<Package size={21} />} label="Products" onClick={() => go("products")} />
              <NavItem active={activeView === "community"} icon={<Users size={21} />} label="Nexus" onClick={() => go("community")} />
              <NavItem active={activeView === "inbox"} icon={<InboxIcon size={21} />} label="Inbox" onClick={() => go("inbox")} />
            </>
          )}
        </nav>

        {!isBuyerWorkspace && (
          <button
            className="fab"
            onClick={() => openCreatePost()}
            aria-label="Share a community update"
          >
            <Plus size={27} />
          </button>
        )}

        {showCreatePost && (
          <CreatePostModal
            user={user}
            notify={notify}
            initialTags={createPostTags}
            onClose={() => setShowCreatePost(false)}
          />
        )}

        {toast && (
          <div className="toast" role="status">
            <Check size={16} />
            {toast}
          </div>
        )}
      </div>
    </>
  );
}

/* =========================================================
   NAVIGATION
   ========================================================= */

function NavItem({
  active,
  icon,
  label,
  onClick,
}) {
  return (
    <button
      className={`nav-item ${active ? "active" : ""}`}
      onClick={onClick}
      type="button"
      aria-current={active ? "page" : undefined}
      title={label}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

function BuyerNavigation({
  activeView,
  cartCount,
  onNavigate,
  iconSize = 18,
}) {
  const items = [
    { view: "home", label: "Home", icon: Home },
    { view: "products", label: "Shop", icon: Package },
    { view: "categories", label: "Categories", icon: Grid2X2 },
    { view: "offers", label: "Deals & offers", icon: Tag },
    { view: "orders", label: "My orders", icon: ShoppingBag },
    { view: "wishlist", label: "Wishlist", icon: Heart },
    {
      view: "cart",
      label: `Shopping cart${cartCount ? ` (${cartCount})` : ""}`,
      icon: ShoppingCart,
    },
    { view: "inbox", label: "Messages", icon: MessageSquare },
    { separator: true, key: "account-divider" },
    { view: "account", label: "My Account", icon: User },
    { view: "support", label: "Help & Support", icon: LifeBuoy },
  ];

  return items.map((item) => {
    if (item.separator) {
      return <div key={item.key} className="buyer-nav-divider" role="separator" />;
    }
    const { view, label, icon: Icon } = item;
    return (
      <NavItem
        key={view}
        active={activeView === view}
        icon={<Icon size={iconSize} />}
        label={label}
        onClick={() => onNavigate(view)}
      />
    );
  });
}

/* =========================================================
   COMMUNITY VIEW
   ========================================================= */

function CommunityView({
  user,
  notify,
  onCreate,
  initialCategory = "All Listings",
  buyerOffersOnly = false,
}) {
  const [posts, setPosts] = useState(() =>
    readJSON(STORAGE.POSTS, []).map(normalizePost)
  );

  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [cursor, setCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [category, setCategory] = useState(initialCategory);

  useEffect(() => {
    const handleDeleted = (event) => {
      const deletedId = String(event.detail || "");

      setPosts((previous) =>
        previous.filter(
          (post) => String(post.id) !== deletedId
        )
      );

      const cached = readJSON(STORAGE.POSTS, []);
      writeJSON(
        STORAGE.POSTS,
        cached.filter(
          (post) => String(idOf(post)) !== deletedId
        )
      );
    };

    window.addEventListener(
      "carebox-post-deleted",
      handleDeleted
    );

    return () =>
      window.removeEventListener(
        "carebox-post-deleted",
        handleDeleted
      );
  }, []);

  const [query, setQuery] = useState("");
  const sentinel = useRef(null);

  const load = useCallback(
    async (cursorValue = null) => {
      if (cursorValue) setLoadingMore(true);
      else setLoading(true);

      try {
        const endpoint = cursorValue
          ? `/feed?cursor=${encodeURIComponent(
              cursorValue
            )}&limit=20`
          : "/feed?limit=20";

        const data = await api(endpoint);

        const incoming = extractArray(data).map(normalizePost);

        setPosts((previous) => {
          if (!cursorValue) return incoming;

          const ids = new Set(
            previous.map((post) => String(post.id))
          );

          return [
            ...previous,
            ...incoming.filter(
              (post) => !ids.has(String(post.id))
            ),
          ];
        });

        setCursor(
          data?.pagination?.nextCursor || null
        );
        setHasMore(
          Boolean(data?.pagination?.hasMore)
        );

        writeJSON(
          STORAGE.POSTS,
          cursorValue
            ? [...readJSON(STORAGE.POSTS, []), ...incoming]
            : incoming
        );
      } catch (error) {
        console.warn("Feed unavailable:", error);

        if (!cursorValue) {
          const cached = readJSON(
            STORAGE.POSTS,
            []
          ).map(normalizePost);

          const localDrafts = readJSON(
            STORAGE.LOCAL_POSTS,
            []
          ).map(normalizePost);

          const combined = [
            ...localDrafts,
            ...cached,
          ];

          const unique = [];
          const ids = new Set();

          for (const post of combined) {
            if (!post) continue;
            const key = String(post.id);
            if (ids.has(key)) continue;
            ids.add(key);
            unique.push(post);
          }

          setPosts(unique);

          if (!unique.length) {
            notify(
              "Marketplace feed offline. Local drafts loaded."
            );
          }
        }
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [notify]
  );

  useEffect(() => {
    const initialLoad = window.setTimeout(() => load(), 0);

    const refresh = () => load();

    window.addEventListener(
      "carebox-refresh",
      refresh
    );

    return () => {
      window.clearTimeout(initialLoad);
      window.removeEventListener(
        "carebox-refresh",
        refresh
      );
    };
  }, [load]);

  useEffect(() => {
    const node = sentinel.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (
          entries[0]?.isIntersecting &&
          hasMore &&
          !loadingMore
        ) {
          load(cursor);
        }
      },
      { rootMargin: "500px" }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [cursor, hasMore, loadingMore, load]);

  const filtered = useMemo(() => {
    return posts.filter((post) => {
      const searchable =
        `${post.title} ${post.description} ${post.tags.join(
          " "
        )}`.toLowerCase();

      const matchesQuery =
        !query.trim() ||
        searchable.includes(
          query.trim().toLowerCase()
        );

      if (!matchesQuery) return false;

      if (category === "All Listings") return true;

      return post.tags.some(
        (tag) =>
          String(tag).toLowerCase() ===
          category.toLowerCase()
      );
    });
  }, [posts, query, category]);

  const handleCreated = (post) => {
    const normalized = normalizePost(post);

    if (!normalized) return;

    setPosts((previous) => [
      normalized,
      ...previous.filter(
        (item) =>
          String(item.id) !==
          String(normalized.id)
      ),
    ]);

    writeJSON(STORAGE.POSTS, [
      normalized,
      ...readJSON(STORAGE.POSTS, []).filter(
        (item) =>
          String(idOf(item)) !==
          String(normalized.id)
      ),
    ]);
  };

  return (
    <section className="community-page">
      {buyerOffersOnly ? (
        <header className="buyer-offers-heading">
          <span>SHOPPING OFFERS</span>
          <h1>Deals &amp; offers</h1>
          <p>Promotional posts shared by the Huduma marketplace community.</p>
        </header>
      ) : (
        <>
          <section className="community-mobile-header">
            <div>
              <span className="eyebrow"><Zap size={12} style={{ display: "inline", marginRight: 4 }} /> HUDUMA NEXUS</span>
              <h1>Marketplace Command Center</h1>
            </div>

            <button
              className="mobile-refresh"
              onClick={() => load()}
              aria-label="Refresh community"
            >
              <RefreshCw size={18} />
            </button>
          </section>

          <section className="composer">
            <UserAvatar user={user} size={40} />

            <button
              className="mind-input"
              onClick={onCreate}
            >
              Post a product showcase or offer...
            </button>

            <button
              className="gallery-button"
              onClick={onCreate}
              aria-label="Add image"
            >
              <ImageIcon size={21} />
            </button>
          </section>
        </>
      )}

      <div className="community-tools">
        <div className="community-search">
          <Search size={16} />
          <input
            value={query}
            onChange={(e) =>
              setQuery(e.target.value)
            }
            placeholder="Search listings and offers..."
          />
        </div>

        <div className="category-scroll">
          {(buyerOffersOnly
            ? ["Promotional"]
            : ["All Listings", "Sell", "Buy", "Promotional", "Digital", "Services"]
          ).map((item) => (
            <button
              key={item}
              className={`category-pill ${
                category === item ? "active" : ""
              }`}
              onClick={() => setCategory(item)}
            >
              {item}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <PostSkeletons />
      ) : filtered.length ? (
        <div className="feed">
          {filtered.map((post) => (
            <CommunityPost
              key={post.id}
              post={post}
              user={user}
              notify={notify}
            />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<ShoppingBag size={31} />}
          title={
            query
              ? "No matching listings"
              : buyerOffersOnly
                ? "No promotional posts yet"
                : "No marketplace posts yet"
          }
          description={
            query
              ? "Try another search filter."
              : buyerOffersOnly
                ? "Promotional posts will appear here when the community shares them."
                : "Create the first product announcement or buyer request."
          }
          action={
            !query && !buyerOffersOnly && (
              <button
                className="primary-button"
                onClick={onCreate}
              >
                <Plus size={16} />
                Create post
              </button>
            )
          }
        />
      )}
      <div
        ref={sentinel}
        className="feed-end"
      >
        {loadingMore && (
          <span>Loading more...</span>
        )}
        {!hasMore && posts.length > 0 && (
          <span>End of feed.</span>
        )}
      </div>

      <div className="sr-only">
        {posts.length} posts loaded
      </div>

      <PostCreationBridge
        onCreated={handleCreated}
      />
    </section>
  );
}

/* =========================================================
   POST CREATION BRIDGE
   ========================================================= */

function PostCreationBridge({ onCreated }) {
  useEffect(() => {
    const handler = (event) => {
      if (event.detail) onCreated(event.detail);
    };

    window.addEventListener(
      "carebox-post-created",
      handler
    );

    return () =>
      window.removeEventListener(
        "carebox-post-created",
        handler
      );
  }, [onCreated]);

  return null;
}

/* =========================================================
   COMMUNITY POST
   ========================================================= */

function CommunityPost({
  post,
  user,
  notify,
}) {
  const [liked, setLiked] = useState(
    Boolean(post.liked)
  );
  const [likeCount, setLikeCount] = useState(
    Number(post.likeCount || 0)
  );
  const [commentCount, setCommentCount] =
    useState(Number(post.commentCount || 0));
  const [shareCount, setShareCount] =
    useState(Number(post.shareCount || 0));

  const [saved, setSaved] = useState(() => {
    const map = readJSON(STORAGE.SAVED, {});
    return Boolean(
      post.saved || map[String(post.id)]
    );
  });

  const [comments, setComments] = useState([]);
  const [commentOpen, setCommentOpen] =
    useState(false);
  const [commentText, setCommentText] =
    useState("");
  const [expanded, setExpanded] =
    useState(false);
  const [menuOpen, setMenuOpen] =
    useState(false);
  const [busy, setBusy] = useState(false);

  const text = post.description || "";
  const long = text.length > 280;
  const displayText =
    !long || expanded
      ? text
      : `${text.slice(0, 280)}...`;

  const author = normalizeUser(post.author);
  const owner = isSameUser(author, user);

  const loadComments = async () => {
    try {
      const data = await api(
        `/posts/${post.id}/comments`
      );
      setComments(
        extractArray(data).map((comment) => ({
          ...comment,
          author: normalizeUser(
            comment.author ||
              comment.user ||
              comment.owner
          ),
        }))
      );
    } catch {
      notify("Could not load comments");
    }
  };

  const toggleLike = async () => {
    const next = !liked;

    setLiked(next);
    setLikeCount((value) =>
      Math.max(0, value + (next ? 1 : -1))
    );

    try {
      await api(`/posts/${post.id}/like`, {
        method: "POST",
        body: JSON.stringify({
          liked: next,
        }),
      });
    } catch {
      setLiked(!next);
      setLikeCount((value) =>
        Math.max(
          0,
          value + (next ? -1 : 1)
        )
      );
      notify("Could not update like");
    }
  };

  const toggleComments = async () => {
    const next = !commentOpen;
    setCommentOpen(next);

    if (next) {
      await loadComments();
    }
  };

  const addComment = async () => {
    const value = commentText.trim();
    if (!value || busy) return;

    setBusy(true);

    const optimistic = {
      id: `temp-${Date.now()}`,
      content: value,
      createdAt: new Date().toISOString(),
      author: user,
    };

    setComments((items) => [
      ...items,
      optimistic,
    ]);
    setCommentText("");
    setCommentCount((count) => count + 1);

    try {
      const data = await api(
        `/posts/${post.id}/comments`,
        {
          method: "POST",
          body: JSON.stringify({
            content: value,
          }),
        }
      );

      const savedComment =
        data?.data || data?.comment;

      if (savedComment) {
        setComments((items) =>
          items.map((item) =>
            item.id === optimistic.id
              ? {
                  ...savedComment,
                  author: normalizeUser(
                    savedComment.author ||
                      savedComment.user ||
                      user
                  ),
                }
              : item
          )
        );
      }
    } catch {
      setComments((items) =>
        items.filter(
          (item) =>
            item.id !== optimistic.id
        )
      );
      setCommentCount((count) =>
        Math.max(0, count - 1)
      );
      notify("Comment could not be saved");
    } finally {
      setBusy(false);
    }
  };

  const toggleSave = async () => {
    const next = !saved;

    setSaved(next);

    const map = readJSON(
      STORAGE.SAVED,
      {}
    );

    if (next) map[String(post.id)] = true;
    else delete map[String(post.id)];

    writeJSON(STORAGE.SAVED, map);

    try {
      await api(`/posts/${post.id}/save`, {
        method: "POST",
        body: JSON.stringify({
          saved: next,
        }),
      });

      notify(
        next
          ? "Listing saved"
          : "Listing removed from saved"
      );
    } catch {
      notify(
        next
          ? "Saved locally; server offline"
          : "Removed locally"
      );
    }
  };

  const sharePost = async () => {
    const shareData = {
      title:
        post.title ||
        "Huduma Quantum Market Listing",
      text: text || post.title || "",
      url: window.location.href,
    };

    try {
      if (navigator.share) {
        await navigator.share(shareData);
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(
          window.location.href
        );
        notify("Listing link copied");
      }

      setShareCount((count) => count + 1);

      api(`/posts/${post.id}/share`, {
        method: "POST",
      }).catch(() => {});
    } catch (error) {
      if (error?.name !== "AbortError") {
        notify("Could not share post");
      }
    }
  };

  const deletePost = async () => {
    if (!owner) return;

    const confirmed = window.confirm(
      "Delete this listing permanently?"
    );

    if (!confirmed) return;

    try {
      await api(`/posts/${post.id}`, {
        method: "DELETE",
      });

      window.dispatchEvent(
        new CustomEvent(
          "carebox-post-deleted",
          {
            detail: post.id,
          }
        )
      );

      notify("Listing deleted");
    } catch {
      notify("Could not delete listing");
    }
  };

  return (
    <article
      id={`post-${post.id}`}
      className="post"
    >
      <div className="post-head">
        <UserAvatar
          user={author}
          size={42}
        />

        <div className="post-author">
          <strong>
            {author?.name ||
              author?.username ||
              "Merchant"}
          </strong>

          <span>
            {timeAgo(post.createdAt)}
            {" · "}
            <Globe2
              size={10}
              style={{
                display: "inline",
                verticalAlign: "middle",
              }}
            />
            {" Public Storefront"}
          </span>
        </div>

        <button
          className="more"
          onClick={() =>
            setMenuOpen((value) => !value)
          }
          aria-label="Post options"
        >
          <MoreHorizontal size={20} />
        </button>

        {menuOpen && (
          <div className="post-menu">
            <button
              onClick={() => {
                toggleSave();
                setMenuOpen(false);
              }}
            >
              <Bookmark
                size={16}
                fill={
                  saved
                    ? "currentColor"
                    : "none"
                }
              />
              {saved
                ? "Unsave listing"
                : "Save listing"}
            </button>

            <button
              onClick={() => {
                sharePost();
                setMenuOpen(false);
              }}
            >
              <Share2 size={16} />
              Reshare
            </button>

            {owner && (
              <button
                className="danger"
                onClick={() => {
                  setMenuOpen(false);
                  deletePost();
                }}
              >
                <Trash2 size={16} />
                Delete listing
              </button>
            )}
          </div>
        )}
      </div>

      {(post.title || text) && (
        <div className="post-body">
          {post.title && (
            <h3>{post.title}</h3>
          )}

          {text && (
            <p>
              {displayText}

              {long && (
                <button
                  className="see-more"
                  onClick={() =>
                    setExpanded(
                      (value) => !value
                    )
                  }
                >
                  {expanded
                    ? " See less"
                    : " See more"}
                </button>
              )}
            </p>
          )}
        </div>
      )}

      {post.image && (
        <div className="post-image">
          <img
            src={post.image}
            alt={
              post.title ||
              "E-commerce listing"
            }
            loading="lazy"
            crossOrigin="anonymous"
          />
        </div>
      )}

      {post.attachment && (
        <a
          className="post-attachment"
          href={post.attachment}
          target="_blank"
          rel="noreferrer"
        >
          <Download size={16} />
          Open attachment
        </a>
      )}

      {post.tags.length > 0 && (
        <div className="tags">
          {post.tags.map(
            (tag, index) => (
              <span
                key={`${tag}-${index}`}
              >
                #{tag}
              </span>
            )
          )}
        </div>
      )}

      <div className="engagement-row">
        <span className="engagement-like">
          <Heart
            size={12}
            fill="currentColor"
          />
          {likeCount}
        </span>

        <span>
          {commentCount}{" "}
          {commentCount === 1
            ? "inquiry"
            : "inquiries"}
          {shareCount > 0 &&
            ` · ${shareCount} shares`}
        </span>
      </div>

      <div className="post-actions">
        <button
          className={liked ? "liked" : ""}
          onClick={toggleLike}
        >
          <Heart
            size={18}
            fill={
              liked
                ? "currentColor"
                : "none"
            }
          />
          Interested
        </button>

        <button
          className={
            commentOpen
              ? "active"
              : ""
          }
          onClick={toggleComments}
        >
          <MessageCircle size={18} />
          Inquire
        </button>

        <button onClick={sharePost}>
          <Send size={18} />
          Share
        </button>
      </div>

      {commentOpen && (
        <div className="comments">
          {comments.map((comment) => (
            <div
              className="comment"
              key={comment.id || comment._id}
            >
              <UserAvatar
                user={comment.author}
                size={30}
              />

              <div className="comment-bubble">
                <strong>
                  {comment.author?.name ||
                    comment.author?.username ||
                    "User"}
                </strong>

                <p>
                  {comment.content}
                </p>

                <span>
                  {timeAgo(
                    comment.createdAt
                  )}
                </span>
              </div>
            </div>
          ))}

          {!comments.length && (
            <div className="no-comments">
              No inquiries yet.
            </div>
          )}

          <div className="comment-compose">
            <UserAvatar
              user={user}
              size={31}
            />

            <input
              value={commentText}
              onChange={(e) =>
                setCommentText(
                  e.target.value
                )
              }
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  addComment();
                }
              }}
              placeholder="Write an inquiry..."
            />

            <button
              onClick={addComment}
              disabled={busy}
              aria-label="Send comment"
            >
              <Send size={16} />
            </button>
          </div>
        </div>
      )}
    </article>
  );
}

/* =========================================================
   CREATE POST MODAL
   ========================================================= */

function CreatePostModal({
  user,
  notify,
  initialTags = "",
  onClose,
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] =
    useState("");
  const [tags, setTags] = useState(initialTags);
  const [image, setImage] = useState(null);
  const [preview, setPreview] =
    useState("");
  const [saving, setSaving] =
    useState(false);
  const [error, setError] = useState("");

  const fileRef = useRef(null);

  const selectImage = (event) => {
    const file =
      event.target.files?.[0];

    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setError(
        "Please select a valid image file."
      );
      return;
    }

    if (file.size > MAX_IMAGE_BYTES) {
      setError(
        "Image must be smaller than 10MB."
      );
      return;
    }

    setError("");
    setImage(file);

    const reader = new FileReader();

    reader.onload = () =>
      setPreview(
        String(reader.result || "")
      );

    reader.readAsDataURL(file);
  };

  const submit = async (event) => {
    event.preventDefault();

    const cleanTitle = title.trim();
    const cleanDescription =
      description.trim();

    if (
      !cleanTitle &&
      !cleanDescription &&
      !image
    ) {
      setError(
        "Add product details or an image before publishing."
      );
      return;
    }

    setSaving(true);
    setError("");

    try {
      const form =
        new FormData();

      if (cleanTitle) {
        form.append(
          "title",
          cleanTitle.slice(
            0,
            POST_TITLE_LIMIT
          )
        );
      }

      if (cleanDescription) {
        form.append(
          "description",
          cleanDescription.slice(
            0,
            POST_TEXT_LIMIT
          )
        );
      }

      if (image) {
        form.append("image", image);
      }

      form.append(
        "tags",
        JSON.stringify(
          tags
            .split(",")
            .map((tag) =>
              tag.trim()
            )
            .filter(Boolean)
        )
      );

      const response =
        await api("/posts", {
          method: "POST",
          body: form,
        });

      const serverPost =
        response?.data ||
        response?.post;

      const fallbackPost = {
        id: `local-${Date.now()}`,
        title: cleanTitle,
        description:
          cleanDescription,
        tags: tags
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean),
        image: preview,
        author: user,
        createdAt:
          new Date().toISOString(),
        likeCount: 0,
        commentCount: 0,
        shareCount: 0,
      };

      const created =
        normalizePost(
          serverPost ||
            fallbackPost
        );

      if (created) {
        window.dispatchEvent(
          new CustomEvent(
            "carebox-post-created",
            {
              detail: created,
            }
          )
        );
      }

      const offlineDrafts = readJSON(
        STORAGE.LOCAL_POSTS,
        []
      );

      writeJSON(
        STORAGE.LOCAL_POSTS,
        offlineDrafts.filter(
          (draft) =>
            !(
              String(draft?.title || "") ===
                String(created?.title || "") &&
              String(draft?.description || "") ===
                String(created?.description || "")
            )
        )
      );

      notify("Listing published successfully");
      onClose();
    } catch (error) {
      console.error(error);

      const localDraft = normalizePost({
        id: `offline-${Date.now()}`,
        title: cleanTitle,
        description:
          cleanDescription,
        tags: tags
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean),
        image: preview,
        author: user,
        createdAt:
          new Date().toISOString(),
        likeCount: 0,
        commentCount: 0,
      });

      const drafts = readJSON(
        STORAGE.LOCAL_POSTS,
        []
      );

      writeJSON(
        STORAGE.LOCAL_POSTS,
        [localDraft, ...drafts]
      );

      setError(
        `${error.message}. Saved locally on this device.`
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (
          event.target ===
          event.currentTarget
        ) {
          onClose();
        }
      }}
    >
      <section
        className="modal create-post-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Create post"
      >
        <div className="modal-header">
          <div>
            <span className="eyebrow">
              COMMUNITY
            </span>
            <h2>Share a community post</h2>
            <p>
              Share an update with the Huduma Market community. Goods and services are published by administrators in Products.
            </p>
          </div>

          <button
            className="modal-close"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={19} />
          </button>
        </div>

        {error && (
          <div className="form-error">
            {error}
          </div>
        )}

        <form
          className="modal-form"
          onSubmit={submit}
        >
          <div
            className="image-picker"
            onClick={() =>
              fileRef.current?.click()
            }
          >
            {preview ? (
              <img
                src={preview}
                alt="Selected preview"
              />
            ) : (
              <>
                <ImageIcon size={30} />
                <strong>
                  Add listing photo
                </strong>
                <span>
                  Optional · up to 10MB
                </span>
              </>
            )}
          </div>

          <input
            ref={fileRef}
            hidden
            type="file"
            accept="image/*"
            onChange={selectImage}
          />

          <input
            className="form-input"
            value={title}
            onChange={(e) =>
              setTitle(e.target.value)
            }
            placeholder="Listing title"
            maxLength={POST_TITLE_LIMIT}
          />

          <textarea
            className="form-input textarea"
            value={description}
            onChange={(e) =>
              setDescription(
                e.target.value
              )
            }
            placeholder="What would you like the community to know?"
            maxLength={POST_TEXT_LIMIT}
          />

          <input
            className="form-input"
            value={tags}
            onChange={(e) =>
              setTags(e.target.value)
            }
            placeholder="Topics: community, news, questions"
          />

          <div className="modal-user">
            <UserAvatar
              user={user}
              size={36}
            />

            <div>
              <strong>
                {user?.name ||
                  user?.username ||
                  "You"}
              </strong>
              <span>
                @{user?.username ||
                  makeUsernameFromEmail(
                    user?.email
                  )}
              </span>
            </div>
          </div>

          <button
            className="primary-button full"
            disabled={saving}
          >
            {saving
              ? "Publishing..."
              : "Share post"}
          </button>
        </form>
      </section>
    </div>
  );
}

/* =========================================================
   PROFILE VIEW
   ========================================================= */

function ProfileView({
  user,
  setUser,
  notify,
}) {
  const [editing, setEditing] =
    useState(false);

  const [name, setName] =
    useState(user?.name || "");

  const [username, setUsername] =
    useState(
      user?.username ||
        makeUsernameFromEmail(
          user?.email
        )
    );

  const [bio, setBio] =
    useState(user?.bio || "");

  const [file, setFile] =
    useState(null);

  const [preview, setPreview] =
    useState(user?.avatar || "");

  const [saving, setSaving] =
    useState(false);

  const fileRef = useRef(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setName(user?.name || "");
      setUsername(
        user?.username ||
          makeUsernameFromEmail(
            user?.email
          )
      );
      setBio(user?.bio || "");
      setPreview(user?.avatar || "");
    }, 0);
    return () => window.clearTimeout(timer);
  }, [user]);

  const chooseAvatar = (event) => {
    const selected =
      event.target.files?.[0];

    if (!selected) return;

    if (!selected.type.startsWith("image/")) {
      notify(
        "Please select an image."
      );
      return;
    }

    if (selected.size > MAX_IMAGE_BYTES) {
      notify(
        "Profile image must be smaller than 10MB."
      );
      return;
    }

    setFile(selected);

    const reader = new FileReader();

    reader.onload = () =>
      setPreview(
        String(reader.result || "")
      );

    reader.readAsDataURL(selected);
  };

  const saveProfile = async () => {
    const cleanName =
      name.trim() ||
      makeUsernameFromEmail(
        user?.email
      );

    const cleanUsername =
      username
        .trim()
        .toLowerCase()
        .replace(
          /[^a-z0-9._-]/g,
          ""
        ) ||
      makeUsernameFromEmail(
        user?.email
      );

    setSaving(true);

    try {
      const form =
        new FormData();

      form.append("name", cleanName);
      form.append(
        "username",
        cleanUsername
      );
      form.append(
        "bio",
        bio.trim()
      );

      if (file) {
        form.append(
          "avatar",
          file
        );
      }

      const response =
        await api("/users/me", {
          method: "PATCH",
          body: form,
        });

      const updated =
        normalizeUser(
          response?.data ||
            response?.user
        );

      const finalUser =
        updated ||
        normalizeUser({
          ...user,
          name: cleanName,
          username: cleanUsername,
          bio: bio.trim(),
          avatar:
            preview ||
            user?.avatar ||
            "",
        });

      setUser(finalUser);
      setEditing(false);
      setFile(null);

      writeJSON(
        STORAGE.USER,
        finalUser
      );

      notify(
        "Profile saved permanently"
      );
    } catch (error) {
      const fallback =
        normalizeUser({
          ...user,
          name:
            name.trim() ||
            makeUsernameFromEmail(
              user?.email
            ),
          username:
            username.trim() ||
            makeUsernameFromEmail(
              user?.email
            ),
          bio: bio.trim(),
          avatar:
            preview ||
            user?.avatar ||
            "",
        });

      setUser(fallback);
      writeJSON(
        STORAGE.USER,
        fallback
      );

      notify(
        `Profile saved on this device. Server offline: ${error.message}`
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="content-view profile-page">
      <div className="profile-cover" />

      <div className="profile-card">
        <div className="profile-avatar-wrap">
          {preview ? (
            <img
              src={preview}
              alt=""
              className="profile-avatar-large"
            />
          ) : (
            <div className="profile-avatar-large profile-avatar-letter">
              {initialsFor(user)}
            </div>
          )}

          {editing && (
            <button
              className="avatar-edit"
              onClick={() =>
                fileRef.current?.click()
              }
              aria-label="Change profile photo"
            >
              <Camera size={15} />
            </button>
          )}
        </div>

        <input
          ref={fileRef}
          hidden
          type="file"
          accept="image/*"
          onChange={chooseAvatar}
        />

        <div className="profile-heading-row">
          <div>
            <h1>
              {user?.name ||
                user?.username ||
                "User"}
            </h1>

            <span>
              @
              {user?.username ||
                makeUsernameFromEmail(
                  user?.email
                )}
            </span>
            <span>
              Account type: {accountTypeLabel(user?.role)}
            </span>
          </div>

          {!editing && (
            <button
              className="secondary-button"
              onClick={() =>
                setEditing(true)
              }
            >
              <Pencil size={16} />
              Edit profile
            </button>
          )}
        </div>

        {editing ? (
          <div className="profile-form">
            <label>
              Full name
              <input
                className="form-input"
                value={name}
                onChange={(e) =>
                  setName(
                    e.target.value
                  )
                }
              />
            </label>

            <label>
              Username
              <input
                className="form-input"
                value={username}
                onChange={(e) =>
                  setUsername(
                    e.target.value
                  )
                }
              />
            </label>

            <label>
              Bio & Store Description
              <textarea
                className="form-input textarea"
                value={bio}
                onChange={(e) =>
                  setBio(
                    e.target.value
                  )
                }
                placeholder="Tell buyers or sellers about your store and items"
              />
            </label>

            <div className="profile-actions">
              <button
                className="secondary-button"
                onClick={() =>
                  setEditing(false)
                }
              >
                Cancel
              </button>

              <button
                className="primary-button"
                disabled={saving}
                onClick={saveProfile}
              >
                <Save size={16} />
                {saving
                  ? "Saving..."
                  : "Save profile"}
              </button>
            </div>
          </div>
        ) : (
          <div className="profile-info">
            <p>
              {user?.bio ||
                "No bio added yet."}
            </p>

            <span>
              {user?.email}
            </span>
          </div>
        )}

        <div className="profile-stats">
          <div>
            <strong>
              {user?.postCount || 0}
            </strong>
            <span>Listings</span>
          </div>

          <div>
            <strong>
              {user?.followersCount || 0}
            </strong>
            <span>Buyers</span>
          </div>

          <div>
            <strong>
              {user?.followingCount || 0}
            </strong>
            <span>Sellers</span>
          </div>
        </div>
      </div>
    </section>
  );
}

/* =========================================================
   INBOX VIEW — BUYER & SELLER MESSAGING
   ========================================================= */

function InboxView({
  user,
  notify,
}) {
  const [mode, setMode] =
    useState("conversations");

  const [conversations, setConversations] =
    useState([]);

  const [users, setUsers] =
    useState([]);

  const [activeConversation, setActiveConversation] =
    useState(null);

  const [messages, setMessages] =
    useState([]);

  const [message, setMessage] =
    useState("");

  const [loading, setLoading] =
    useState(true);

  const [usersLoading, setUsersLoading] =
    useState(false);

  const [search, setSearch] =
    useState("");

  const [sending, setSending] =
    useState(false);

  const loadConversations =
    useCallback(async () => {
      try {
        const data =
          await api("/conversations");

        setConversations(
          extractArray(data)
        );
      } catch (error) {
        console.warn(
          "Conversations unavailable:",
          error
        );
      } finally {
        setLoading(false);
      }
    }, []);

  const loadUsers =
    useCallback(async () => {
      setUsersLoading(true);

      try {
        const data =
          await api("/users?limit=100");

        const list =
          extractArray(data, [
            "users",
            "data",
          ]).map(normalizeUser);

        setUsers(
          list.filter(
            (candidate) =>
              !isSameUser(
                candidate,
                user
              )
          )
        );
      } catch {
        try {
          const data =
            await api(
              "/search?q="
            );

          const list =
            data?.data?.users ||
            data?.users ||
            [];

          setUsers(
            list
              .map(normalizeUser)
              .filter(
                (candidate) =>
                  !isSameUser(
                    candidate,
                    user
                  )
              )
          );
        } catch {
          notify(
            "Unable to load platform accounts."
          );
        }
      } finally {
        setUsersLoading(false);
      }
    }, [notify, user]);

  useEffect(() => {
    const initialLoad = window.setTimeout(
      loadConversations,
      0
    );

    const timer =
      setInterval(
        loadConversations,
        15000
      );

    return () => {
      window.clearTimeout(initialLoad);
      clearInterval(timer);
    };
  }, [loadConversations]);

  const openConversation =
    async (conversation) => {
      setActiveConversation(
        conversation
      );
      setMode("conversations");

      const conversationId =
        idOf(conversation);

      if (!conversationId) return;

      try {
        const data =
          await api(
            `/conversations/${conversationId}/messages`
          );

        setMessages(
          extractArray(data)
        );
      } catch {
        setMessages([]);
        notify(
          "Could not load messages"
        );
      }
    };

  const startConversation =
    async (person) => {
      const participantId =
        idOf(person);

      if (!participantId) {
        notify(
          "This account has no valid ID."
        );
        return;
      }

      try {
        const data =
          await api(
            "/conversations",
            {
              method: "POST",
              body: JSON.stringify({
                participantId,
              }),
            }
          );

        const conversation =
          data?.data ||
          data?.conversation;

        if (conversation) {
          setConversations(
            (previous) => {
              const cid =
                String(
                  idOf(
                    conversation
                  )
                );

              const without =
                previous.filter(
                  (item) =>
                    String(
                      idOf(item)
                    ) !== cid
                );

              return [
                conversation,
                ...without,
              ];
            }
          );

          await openConversation(
            conversation
          );
        }

        notify(
          `Conversation with ${
            person.name ||
            person.username
          } opened`
        );
      } catch (error) {
        notify(
          `Could not start conversation: ${error.message}`
        );
      }
    };

  const sendMessage =
    async () => {
      const text =
        message.trim();

      if (
        !text ||
        !activeConversation ||
        sending
      )
        return;

      const conversationId =
        idOf(activeConversation);

      if (!conversationId) return;

      setSending(true);

      const optimistic = {
        id: `temp-${Date.now()}`,
        content: text,
        text,
        sender: user,
        createdAt:
          new Date().toISOString(),
      };

      setMessages(
        (items) => [
          ...items,
          optimistic,
        ]
      );

      setMessage("");

      try {
        const data =
          await api(
            `/conversations/${conversationId}/messages`,
            {
              method: "POST",
              body: JSON.stringify({
                content: text,
              }),
            }
          );

        const saved =
          data?.data ||
          data?.message;

        if (saved) {
          setMessages(
            (items) =>
              items.map(
                (item) =>
                  item.id ===
                  optimistic.id
                    ? saved
                    : item
              )
          );
        }

        loadConversations();
      } catch {
        setMessages(
          (items) =>
            items.filter(
              (item) =>
                item.id !==
                optimistic.id
            )
        );

        notify(
          "Message could not be sent"
        );
      } finally {
        setSending(false);
      }
    };

  const filteredUsers =
    users.filter((candidate) => {
      const value =
        `${candidate.name} ${candidate.username} ${candidate.email}`
          .toLowerCase();

      return value.includes(
        search.trim().toLowerCase()
      );
    });

  return (
    <section className="content-view inbox-view">
      <div className="inbox-heading">
        <div>
          <span className="eyebrow">
            MESSAGING NEXUS
          </span>
          <h1>Buyer & Seller Inbox</h1>
          <p>
            Direct communication channel for purchases, orders, and custom seller quotes.
          </p>
        </div>

        <button
          className="secondary-button"
          onClick={() =>
            setMode(
              mode ===
                "people"
                ? "conversations"
                : "people"
            )
          }
        >
          {mode === "people"
            ? "Conversations"
            : "Find Buyer / Seller"}
        </button>
      </div>

      <div className="inbox-layout">
        <aside className="conversation-panel">
          {mode === "people" ? (
            <>
              <div className="panel-title">
                <UserPlus size={17} />
                <strong>
                  Merchants & Buyers
                </strong>
              </div>

              <div className="panel-search">
                <Search size={15} />
                <input
                  value={search}
                  onChange={(e) =>
                    setSearch(
                      e.target.value
                    )
                  }
                  placeholder="Search accounts..."
                />
              </div>

              {usersLoading ? (
                <div className="loading-box">
                  Loading accounts...
                </div>
              ) : filteredUsers.length ? (
                filteredUsers.map(
                  (person) => (
                    <button
                      key={idOf(person)}
                      className="person-row"
                      onClick={() =>
                        startConversation(
                          person
                        )
                      }
                    >
                      <UserAvatar
                        user={person}
                        size={43}
                      />

                      <div>
                        <strong>
                          {person.name ||
                            person.username}
                        </strong>
                        <span>
                          @
                          {person.username ||
                            makeUsernameFromEmail(
                              person.email
                            )}
                        </span>
                      </div>

                      <MessageSquare
                        size={17}
                      />
                    </button>
                  )
                )
              ) : (
                <EmptyState
                  icon={<Users size={27} />}
                  title="No accounts found"
                  description="No registered buyers or sellers match your filter."
                />
              )}
            </>
          ) : (
            <>
              <div className="panel-title">
                <MessageSquare size={17} />
                <strong>
                  Conversations
                </strong>
              </div>

              {loading ? (
                <div className="loading-box">
                  Loading conversations...
                </div>
              ) : conversations.length ? (
                conversations.map(
                  (conversation) => {
                    const person =
                      normalizeUser(
                        conversation.otherUser ||
                          conversation.participant ||
                          conversation.user ||
                          {}
                      );

                    const cid =
                      idOf(
                        conversation
                      );

                    return (
                      <button
                        key={cid}
                        className={`conversation ${
                          idOf(
                            activeConversation
                          ) === cid
                            ? "active"
                            : ""
                        }`}
                        onClick={() =>
                          openConversation(
                            conversation
                          )
                        }
                      >
                        <UserAvatar
                          user={person}
                          size={43}
                        />

                        <div>
                          <strong>
                            {person.name ||
                              person.username ||
                              "Merchant"}
                          </strong>

                          <p>
                            {conversation
                              .lastMessage
                              ?.content ||
                              "Start chat"}
                          </p>

                          <span>
                            {timeAgo(
                              conversation
                                .lastMessage
                                ?.createdAt
                            )}
                          </span>
                        </div>

                        {conversation.unreadCount >
                          0 && (
                          <b className="unread">
                            {
                              conversation.unreadCount
                            }
                          </b>
                        )}
                      </button>
                    );
                  }
                )
              ) : (
                <div className="empty-conversations">
                  <MessageSquare
                    size={30}
                  />
                  <strong>
                    No active chats
                  </strong>
                  <span>
                    Select "Find Buyer / Seller" to browse marketplace accounts.
                  </span>
                  <button
                    className="primary-button"
                    onClick={async () => {
                      setMode("people");
                      if (!users.length)
                        await loadUsers();
                    }}
                  >
                    Find accounts
                  </button>
                </div>
              )}
            </>
          )}
        </aside>

        <section className="chat-panel">
          {!activeConversation ? (
            <div className="chat-empty">
              <MessageSquare
                size={42}
              />
              <h3>
                Select a conversation
              </h3>
              <p>
                Chat directly with any registered buyer or seller.
              </p>

              <button
                className="primary-button"
                onClick={async () => {
                  setMode("people");
                  if (!users.length)
                    await loadUsers();
                }}
              >
                <UserPlus size={16} />
                Start conversation
              </button>
            </div>
          ) : (
            <>
              <div className="chat-header">
                <button
                  className="chat-back"
                  onClick={() =>
                    setActiveConversation(
                      null
                    )
                  }
                  aria-label="Back"
                >
                  <ArrowLeft size={18} />
                </button>

                <UserAvatar
                  user={normalizeUser(
                    activeConversation.otherUser ||
                      activeConversation.participant
                  )}
                  size={39}
                />

                <div>
                  <strong>
                    {normalizeUser(
                      activeConversation.otherUser ||
                        activeConversation.participant
                    )?.name ||
                      "Conversation"}
                  </strong>

                  <span>
                    Direct E-Commerce Chat
                  </span>
                </div>
              </div>

              <div className="messages">
                {messages.map(
                  (item) => {
                    const sender =
                      normalizeUser(
                        item.sender ||
                          item.author
                      );

                    const mine =
                      isSameUser(
                        sender,
                        user
                      );

                    return (
                      <div
                        key={
                          item.id ||
                          item._id
                        }
                        className={`message-row ${
                          mine
                            ? "mine"
                            : ""
                        }`}
                      >
                        {!mine && (
                          <UserAvatar
                            user={sender}
                            size={27}
                          />
                        )}

                        <div className="message-bubble">
                          <p>
                            {item.content ||
                              item.text ||
                              ""}
                          </p>

                          <span>
                            {timeAgo(
                              item.createdAt
                            )}
                          </span>
                        </div>
                      </div>
                    );
                  }
                )}
              </div>

              <div className="message-compose">
                <input
                  value={message}
                  onChange={(e) =>
                    setMessage(
                      e.target.value
                    )
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      sendMessage();
                    }
                  }}
                  placeholder="Write a message..."
                />

                <button
                  onClick={sendMessage}
                  disabled={sending}
                  aria-label="Send message"
                >
                  <Send size={17} />
                </button>
              </div>
            </>
          )}
        </section>
      </div>
    </section>
  );
}

/* =========================================================
   SEARCH
   ========================================================= */

function SearchView({ notify, query, setQuery, buyerMode }) {
  const [results, setResults] =
    useState({
      users: [],
      posts: [],
      products: [],
    });

  const [loading, setLoading] =
    useState(false);

  const runSearch = useCallback(
    async (value) => {
      const q = value.trim();

      if (!q) {
        setResults({
          users: [],
          posts: [],
          products: [],
        });
        return;
      }

      setLoading(true);

      try {
        const data =
          await api(
            `/search?q=${encodeURIComponent(
              q
            )}`
          );

        setResults({
          users:
            data?.data?.users ||
            data?.users ||
            [],
          posts:
            data?.data?.posts ||
            data?.posts ||
            [],
          products:
            data?.data?.products ||
            data?.products ||
            [],
        });
      } catch {
        notify(
          "Search service unavailable"
        );
      } finally {
        setLoading(false);
      }
    },
    [notify]
  );

  useEffect(() => {
    const timer =
      setTimeout(
        () => runSearch(query),
        350
      );

    return () =>
      clearTimeout(timer);
  }, [query, runSearch]);

  return (
    <section className="content-view">
      <PageHeading
        eyebrow={buyerMode ? "SHOPPING SEARCH" : "SEARCH ENGINE"}
        title={buyerMode ? "Find products" : "Explore Products & Accounts"}
        description={buyerMode
          ? "Search marketplace products by name, brand, or category."
          : "Discover products, connect with buyers and sellers, and explore marketplace offers across Huduma."}
      />

      <div className="search-field-large">
        <Search size={18} />
        <input
          autoFocus
          value={query}
          onChange={(e) =>
            setQuery(
              e.target.value
            )
          }
          aria-label={buyerMode ? "Search products" : "Search marketplace"}
          placeholder={buyerMode
            ? "Search products, brands & categories..."
            : "Search items, accounts, tags..."}
        />
      </div>

      {loading ? (
        <div className="loading-box">
          Searching marketplace...
        </div>
      ) : (
        <div className="search-results">
          {buyerMode ? (
            <SearchSection
              title="Shopping results"
              items={results.products}
              render={(item) => (
                <div className="search-result">
                  <strong>{item.name || item.title}</strong>
                  <span>
                    KES {Number(item.price || 0).toLocaleString()}
                    {item.category ? ` · ${item.category}` : ""}
                  </span>
                </div>
              )}
            />
          ) : (
            <>
              <SearchSection
                title="Sellers & Buyers"
                items={results.users}
                render={(item) => (
                  <div className="search-person">
                    <UserAvatar user={item} size={40} />
                    <div>
                      <strong>{item.name || item.username}</strong>
                      <span>@{item.username || makeUsernameFromEmail(item.email)}</span>
                    </div>
                  </div>
                )}
              />
              <SearchSection
                title="Marketplace Listings"
                items={results.posts}
                render={(item) => (
                  <div className="search-result">
                    <strong>{item.title || item.description || "Listing"}</strong>
                    <span>{item.author?.name || item.author?.username || "Merchant"}</span>
                  </div>
                )}
              />
              <SearchSection
                title="Products"
                items={results.products}
                render={(item) => (
                  <div className="search-result">
                    <strong>{item.name || item.title}</strong>
                    <span>KES {Number(item.price || 0).toLocaleString()}</span>
                  </div>
                )}
              />
            </>
          )}
        </div>
      )}
    </section>
  );
}

function SearchSection({
  title,
  items,
  render,
}) {
  return (
    <section className="search-section">
      <h2>{title}</h2>

      {items.length ? (
        <div>
          {items.map(
            (item, index) => (
              <div
                key={
                  idOf(item) ||
                  index
                }
              >
                {render(item)}
              </div>
            )
          )}
        </div>
      ) : (
        <div className="small-empty">
          No results match this category.
        </div>
      )}
    </section>
  );
}

/* =========================================================
   HOME VIEW
   ========================================================= */

function CommerceStat({ label, value, note }) {
  return (
    <article className="commerce-stat">
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{note}</small>
    </article>
  );
}

function marketplaceImageSource(image) {
  return image?.startsWith("/uploads/") ? `${BACKEND_URL}${image}` : image || "";
}

function BuyerProductCollection({
  title,
  description,
  products,
  onAddToCart,
  onOpenProduct,
  wishlistIds,
  wishlistBusy,
  wishlistError,
  onToggleWishlist,
  loading = false,
  error = "",
  onRetry,
  emptyMessage,
  trending = false,
}) {
  return (
    <section className="buyer-home-section" aria-labelledby={`buyer-section-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}>
      <div className="buyer-home-section-heading">
        <div>
          <p className="buyer-home-eyebrow">{trending ? "REAL MARKETPLACE ACTIVITY" : "CURATED FOR SHOPPING"}</p>
          <h2 id={`buyer-section-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}>{title}</h2>
          <p>{description}</p>
        </div>
        {trending && <span className="buyer-trending-source">Sales + wishlist activity</span>}
      </div>
      {error && (
        <div className="buyer-home-inline-error" role="alert">
          <span>{error}</span>
          {onRetry && <button className="secondary-button" type="button" onClick={onRetry}>Retry</button>}
        </div>
      )}
      {wishlistError && <p className="buyer-home-inline-error" role="status">{wishlistError}</p>}
      {loading ? (
        <p className="buyer-home-empty" role="status">Loading {trending ? "trending" : "marketplace"} products…</p>
      ) : error ? null : products.length ? (
        <div className="buyer-home-product-grid">
          {products.map((product) => {
            const productId = idOf(product);
            const saved = wishlistIds.some((id) => String(id) === String(productId));
            const hasVariants = Array.isArray(product.variants) && product.variants.length > 0;
            const stock = hasVariants
              ? product.variants.reduce((total, variant) => total + Number(variant.stock || 0), 0)
              : Number(product.stock || 0);
            const image = marketplaceImageSource(product.image || product.imageUrl);
            return (
              <article className="product-card buyer-home-product-card" key={productId}>
                <div className="product-image">
                  {image ? (
                    <img src={image} alt={product.name || "Marketplace product"} loading="lazy" />
                  ) : (
                    <div className="product-image-placeholder">
                      <Package size={28} />
                      <span>Product image coming soon</span>
                    </div>
                  )}
                  {trending && <span className="buyer-trending-badge">Trending</span>}
                </div>
                <div className="product-info">
                  <span className="product-category-label">
                    {product.listingType === "service" ? "Service" : "Goods"} · {product.category || "Marketplace"}
                  </span>
                  <h3>{product.name || "Marketplace product"}</h3>
                  <p>{product.description || "Explore this marketplace listing."}</p>
                  <div className="product-price-row">
                    <strong>{moneyText(productPrice(product))}</strong>
                    {productPrice(product) < Number(product.price || 0) && (
                      <del>{moneyText(product.price)}</del>
                    )}
                  </div>
                  {Number(product.rating || product.averageRating || product.ratings?.average || 0) > 0 && (
                    <div className="buyer-home-product-rating" aria-label={`${Number(product.rating || product.averageRating || product.ratings?.average).toFixed(1)} out of 5 stars`}>
                      <Star size={13} fill="currentColor" />
                      <strong>{Number(product.rating || product.averageRating || product.ratings?.average).toFixed(1)}</strong>
                      {Number(product.reviewCount || product.reviewsCount || product.ratings?.count || 0) > 0 && (
                        <span>({Number(product.reviewCount || product.reviewsCount || product.ratings?.count)})</span>
                      )}
                    </div>
                  )}
                  <div className="buyer-home-product-actions">
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => onOpenProduct(product)}
                    >
                      {hasVariants ? "Choose options" : "View product"}
                    </button>
                    <button
                      type="button"
                      className={`buyer-home-wishlist-button${saved ? " saved" : ""}`}
                      onClick={() => onToggleWishlist(product)}
                      disabled={wishlistBusy === productId}
                      aria-label={`${saved ? "Remove" : "Save"} ${product.name} ${saved ? "from" : "to"} wishlist`}
                      aria-pressed={saved}
                    >
                      <Heart size={16} fill={saved ? "currentColor" : "none"} />
                    </button>
                    <button
                      type="button"
                      className="primary-button"
                      onClick={() => hasVariants ? onOpenProduct(product) : onAddToCart(product, 1)}
                      disabled={stock < 1}
                    >
                      {stock < 1 ? "Out of stock" : hasVariants ? "Select variant" : "Add to cart"}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <p className="buyer-home-empty" role={trending ? "status" : undefined}>
          {emptyMessage}
        </p>
      )}
    </section>
  );
}

function BuyerHomePage({
  go,
  onBannerAction,
  onSelectCategory,
  settings,
  categories,
  homepageLoading,
  heroProducts,
  heroProduct: selectedHeroProduct,
  trendingProducts,
  trendingLoading,
  trendingError,
  loadTrending,
  featuredProducts,
  specialOffers,
  recommendedProducts,
  onAddToCart,
  onOpenProduct,
  wishlistIds,
  wishlistBusy,
  wishlistError,
  onToggleWishlist,
  homepageError,
  orders,
  loading,
  error,
  loadData,
  deliveredOrders,
  deliveredRevenue,
}) {
  const banner = settings?.homeBanners?.[0];
  const heroConfig = settings?.homeHero || (banner ? {
    mode: "custom",
    enabled: true,
    title: banner.title,
    subtitle: banner.description,
    imageUrl: banner.imageUrl,
    buttonLabel: banner.buttonLabel,
    destination: banner.destination,
  } : {
    mode: "automatic",
    enabled: true,
    title: "",
    subtitle: "",
    imageUrl: "",
    buttonLabel: "Shop now",
    destination: "#public-catalog",
  });
  const heroSlides = heroConfig.mode === "automatic" && Array.isArray(heroProducts)
    ? heroProducts
    : [];
  const heroSlideKey = heroSlides.map((product) => String(idOf(product))).join("|");
  const [heroSlideIndex, setHeroSlideIndex] = useState(0);
  const [heroPaused, setHeroPaused] = useState(false);
  useEffect(() => {
    if (heroConfig.mode !== "automatic" || heroSlides.length < 2 || heroPaused ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return undefined;
    const timer = window.setInterval(() => {
      setHeroSlideIndex((index) => (index + 1) % heroSlides.length);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [heroConfig.mode, heroPaused, heroSlideKey, heroSlides.length]);
  const activeHeroSlideIndex = heroSlides.length ? heroSlideIndex % heroSlides.length : 0;
  const heroItem = heroConfig.mode === "product"
    ? selectedHeroProduct
    : heroConfig.mode === "automatic"
      ? heroSlides[activeHeroSlideIndex]
      : null;
  const heroImage = heroConfig.mode === "custom"
    ? marketplaceImageSource(heroConfig.imageUrl)
    : marketplaceImageSource(heroItem?.image || heroItem?.imageUrl);
  const [failedHeroImage, setFailedHeroImage] = useState("");
  const heroImageFailed = Boolean(heroImage && failedHeroImage === heroImage);
  const heroSubtitle = heroConfig.subtitle || heroItem?.description ||
    (heroConfig.mode === "custom"
      ? "Discover the latest from the Huduma marketplace."
      : "Discover new products from approved Huduma sellers.");
  const heroAction = () => {
    if (heroItem) onOpenProduct(heroItem);
    else if (heroConfig.mode === "custom") onBannerAction(heroConfig);
    else go("products");
  };

  return (
    <section className="content-view buyer-home-view">
      <style>{`
        .buyer-home-view{gap:20px}
        .buyer-home-hero{position:relative;isolation:isolate;overflow:hidden;min-height:340px;padding:clamp(26px,4vw,48px);display:grid;grid-template-columns:minmax(0,1.15fr) minmax(300px,.85fr);align-items:center;gap:clamp(24px,3vw,38px);border:1px solid var(--border-color);border-radius:26px;background:radial-gradient(ellipse at 78% 50%,rgba(201,167,240,.18),transparent 42%),var(--bg-panel);box-shadow:var(--market-shadow)}
        .buyer-home-hero-copy{position:relative;z-index:2;max-width:540px;display:grid;justify-items:start;gap:17px}
        .buyer-home-hero-label{display:inline-flex;align-items:center;gap:8px;margin:0;padding:8px 12px;border:1px solid rgba(117,67,165,.22);border-radius:999px;background:rgba(201,167,240,.14);color:var(--market-purple);font-size:10px;font-weight:900;letter-spacing:.13em}
        .buyer-home-hero-label svg{color:var(--market-purple-soft)}
        .buyer-home-hero h1{max-width:550px;margin:0;color:var(--text-main);font-size:clamp(38px,3.1vw,46px);font-weight:760;line-height:1.03;letter-spacing:-.045em}
        .buyer-home-hero h1 span{color:var(--market-purple)}
        .buyer-home-hero-copy>p:not(.buyer-home-hero-label){max-width:460px;margin:0;color:var(--text-muted);font-size:15px;line-height:1.7}
        .buyer-home-cta-row{display:flex;flex-wrap:wrap;gap:11px;margin-top:3px}
        .buyer-home-cta-row .primary-button,.buyer-home-cta-row .secondary-button{min-height:48px;padding:0 20px;border-radius:13px;font-weight:800;transition:transform .18s ease,box-shadow .18s ease,border-color .18s ease}
        .buyer-home-cta-row .primary-button:hover,.buyer-home-cta-row .secondary-button:hover{transform:translateY(-2px)}
        .buyer-home-cta-row .primary-button:hover{box-shadow:0 12px 26px rgba(91,52,127,.2)}
        .buyer-home-cta-row .secondary-button{border:1px solid rgba(117,67,165,.25);background:rgba(201,167,240,.12);color:var(--text-main)}
        .buyer-home-spotlight-link{max-width:100%;display:flex;align-items:center;gap:8px;color:var(--text-muted);font-size:12px;line-height:1.5}
        .buyer-home-spotlight-link strong{color:var(--text-main)}
        .buyer-home-spotlight-link button{padding:4px 0;background:transparent;color:var(--market-purple);font-size:12px;font-weight:800;text-decoration:underline;text-underline-offset:3px}
        .buyer-home-visual{position:relative;isolation:isolate;min-width:0;min-height:290px;display:grid;place-items:center}
        .buyer-home-visual-glow{position:absolute;z-index:-1;width:min(78%,330px);aspect-ratio:1;border-radius:50%;background:radial-gradient(circle,rgba(201,167,240,.4) 0%,rgba(201,167,240,.12) 48%,transparent 72%)}
        .buyer-home-visual-main{position:relative;width:min(72%,320px);height:270px;overflow:hidden;border:1px solid rgba(117,67,165,.2);border-radius:25px;background:var(--bg-card);box-shadow:0 24px 55px rgba(91,52,127,.2);transform:rotate(-3deg);transition:transform .35s ease,box-shadow .35s ease}
        .buyer-home-visual-main>img{width:100%;height:100%;object-fit:contain;padding:16px;background:linear-gradient(145deg,rgba(255,247,252,.96),rgba(201,167,240,.22))}
        .buyer-home-visual-main.is-banner>img{object-fit:cover;padding:0;background:var(--bg-panel)}
        .buyer-home-visual-caption{position:absolute;right:10px;bottom:10px;left:10px;display:grid;gap:4px;padding:12px 14px;border:1px solid rgba(255,255,255,.55);border-radius:15px;background:rgba(255,247,252,.92);color:#5B347F;box-shadow:0 9px 24px rgba(91,52,127,.15);backdrop-filter:blur(12px)}
        .buyer-home-visual-caption small{font-size:9px;font-weight:900;letter-spacing:.12em;text-transform:uppercase;color:#7543A5}
        .buyer-home-visual-caption strong{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px}
        .buyer-home-visual-caption span,.buyer-home-visual-caption p{margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;line-height:1.5;color:#5B347F}
        .buyer-home-visual-caption button{justify-self:start;display:inline-flex;align-items:center;gap:5px;margin-top:3px;padding:0;background:transparent;color:#7543A5;font-size:11px;font-weight:900}
        .buyer-home-product-float{position:absolute;z-index:1;width:min(44%,190px);min-height:88px;padding:9px;display:flex;align-items:center;gap:10px;border:1px solid var(--border-color);border-radius:17px;background:var(--bg-card);box-shadow:0 14px 32px rgba(91,52,127,.16);transition:transform .2s ease}
        .buyer-home-product-float-1{top:7%;right:0;transform:rotate(4deg)}
        .buyer-home-product-float-2{bottom:4%;left:0;transform:rotate(3deg)}
        .buyer-home-product-float img{width:62px;height:62px;flex:0 0 62px;object-fit:cover;border-radius:11px;background:rgba(201,167,240,.15)}
        .buyer-home-product-float div{min-width:0;display:grid;gap:3px}
        .buyer-home-product-float small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--text-muted);font-size:9px}
        .buyer-home-product-float strong{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--text-main);font-size:11px}
        .buyer-home-product-float span{color:var(--market-purple);font-size:10px;font-weight:800}
        .buyer-home-visual-empty{position:relative;width:min(72%,320px);height:260px;display:grid;place-items:center;overflow:hidden;border:1px solid rgba(117,67,165,.2);border-radius:26px;background:linear-gradient(145deg,rgba(255,247,252,.96),rgba(201,167,240,.2));box-shadow:0 24px 55px rgba(91,52,127,.16);transform:rotate(-3deg)}
        .buyer-home-visual-orbit{position:absolute;width:74%;aspect-ratio:1;border:1px solid rgba(117,67,165,.18);border-radius:50%;box-shadow:0 0 0 18px rgba(201,167,240,.08),0 0 0 38px rgba(201,167,240,.05)}
        .buyer-home-visual-bag{width:112px;height:112px;display:grid;place-items:center;border:1px solid rgba(117,67,165,.2);border-radius:30px;background:rgba(255,255,255,.72);color:#7543A5;box-shadow:0 18px 38px rgba(91,52,127,.17)}
        .buyer-home-visual-fallback-label{position:absolute;right:14px;bottom:14px;left:14px;padding:11px 13px;border:1px solid rgba(117,67,165,.14);border-radius:14px;background:rgba(255,247,252,.92);color:#5B347F;text-align:center;font-size:11px;font-weight:800}
        @media(hover:hover){.buyer-home-hero:hover .buyer-home-visual-main{transform:rotate(0) translateY(-2px);box-shadow:0 28px 60px rgba(91,52,127,.24)}.buyer-home-product-float:hover{z-index:2;transform:translateY(-4px) rotate(0)}}
        .buyer-home-section{display:grid;gap:14px;min-width:0}
        .buyer-home-section-heading{display:flex;align-items:flex-end;justify-content:space-between;gap:16px}
        .buyer-home-section-heading>div{display:grid;gap:5px}
        .buyer-home-section-heading h2{margin:0;font-size:clamp(21px,2.4vw,27px);letter-spacing:-.025em}
        .buyer-home-section-heading>div>p:last-child{margin:0;color:var(--text-muted);font-size:13px;line-height:1.5}
        .buyer-home-category-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
        .buyer-home-category{min-width:0;min-height:88px;padding:14px;display:flex;align-items:center;gap:12px;text-align:left;border:1px solid var(--border-color);border-radius:16px;background:var(--bg-panel);color:var(--text-main);transition:transform .18s ease,border-color .18s ease,box-shadow .18s ease}
        .buyer-home-category:hover{transform:translateY(-2px);border-color:var(--market-purple-soft);box-shadow:var(--market-shadow)}
        .buyer-home-category-image{width:48px;height:48px;flex:0 0 48px;display:grid;place-items:center;overflow:hidden;border-radius:13px;background:rgba(201,167,240,.16);color:var(--market-purple)}
        .buyer-home-category-image img{width:100%;height:100%;object-fit:cover}
        .buyer-home-category strong{overflow-wrap:anywhere;font-size:13px}
        .buyer-trending-source,.buyer-trending-badge{padding:6px 10px;border:1px solid rgba(117,67,165,.26);border-radius:999px;background:rgba(201,167,240,.18);color:var(--market-purple);font-size:10px;font-weight:800;white-space:nowrap}
        .buyer-home-product-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}
        .buyer-home-product-card{min-width:0;overflow:hidden}
        .buyer-home-product-card .product-image{position:relative}
        .buyer-home-product-card .buyer-trending-badge{position:absolute;top:10px;left:10px}
        .buyer-home-product-card .product-info{gap:8px}
        .buyer-home-product-card .product-info h3{margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .buyer-home-product-card .product-info>p{display:-webkit-box;overflow:hidden;-webkit-line-clamp:2;-webkit-box-orient:vertical}
        .buyer-home-product-actions{display:grid;grid-template-columns:minmax(0,1fr) 40px;gap:8px;align-items:center}
        .buyer-home-product-actions .primary-button{grid-column:1/-1;min-height:40px}
        .buyer-home-product-actions .secondary-button{min-width:0}
        .buyer-home-wishlist-button{width:40px;height:40px;display:grid;place-items:center;border:1px solid var(--border-color);border-radius:12px;background:var(--bg-input);color:var(--market-purple);transition:background .18s ease,transform .18s ease}
        .buyer-home-wishlist-button:hover,.buyer-home-wishlist-button.saved{background:rgba(201,167,240,.25);transform:translateY(-1px)}
        .buyer-home-product-rating{min-height:20px;display:flex;align-items:center;gap:4px;color:var(--market-purple);font-size:11px}
        .buyer-home-product-rating strong{color:var(--text-main);font-size:11px}
        .buyer-home-product-rating span{color:var(--text-muted)}
        .buyer-mobile-category-chips{display:none}
        .buyer-home-empty{margin:0;padding:20px;border:1px dashed var(--border-color);border-radius:15px;color:var(--text-muted);background:var(--bg-panel);line-height:1.6}
        .buyer-home-inline-error{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0;padding:11px 14px;border:1px solid var(--border-color);border-radius:12px;color:var(--text-muted);background:var(--bg-panel);font-size:13px}
        .buyer-home-trust-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
        .buyer-home-trust-card{padding:16px;display:flex;align-items:flex-start;gap:12px;border:1px solid var(--border-color);border-radius:15px;background:var(--bg-panel)}
        .buyer-home-trust-card>span{width:38px;height:38px;flex:0 0 38px;display:grid;place-items:center;border-radius:12px;background:rgba(201,167,240,.18);color:var(--market-purple)}
        .buyer-home-trust-card h3{margin:0 0 4px;font-size:14px}
        .buyer-home-trust-card p{margin:0;color:var(--text-muted);font-size:12px;line-height:1.5}
        .buyer-home-view .commerce-status{border-color:rgba(117,67,165,.3);background:rgba(201,167,240,.16);color:var(--market-purple)}
        @media(max-width:1050px){.buyer-home-product-grid{grid-template-columns:repeat(3,minmax(0,1fr))}.buyer-home-category-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
        @media(max-width:760px){.buyer-home-product-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.buyer-home-category-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.buyer-home-trust-grid{grid-template-columns:1fr}}
        @media(max-width:700px){.buyer-home-hero{grid-template-columns:minmax(0,1fr);gap:10px;min-height:0;padding:22px 20px 16px}.buyer-home-hero-copy{gap:11px}.buyer-home-hero h1{max-width:520px;font-size:clamp(30px,7.8vw,40px)}.buyer-home-hero-copy>p:not(.buyer-home-hero-label){font-size:14px}.buyer-home-visual{min-height:205px}.buyer-home-visual-main,.buyer-home-visual-empty{height:188px}.buyer-home-product-float{min-height:72px;padding:7px;gap:7px}.buyer-home-product-float img{width:48px;height:48px;flex-basis:48px}.buyer-home-product-float strong{font-size:10px}}
        @media(max-width:520px){.buyer-home-view{gap:14px}.buyer-home-section-heading{align-items:flex-start;flex-direction:column}.buyer-trending-source{white-space:normal}.buyer-home-product-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.buyer-home-category-grid{display:none}.buyer-mobile-category-chips{display:flex}.buyer-home-category{min-height:76px;padding:10px}.buyer-home-category-image{width:40px;height:40px;flex-basis:40px}.buyer-home-inline-error{align-items:stretch;flex-direction:column}.buyer-home-product-card .product-info{padding:9px}.buyer-home-product-card .product-info h3{font-size:13px}.buyer-home-product-card .product-info>p{display:none}.buyer-home-product-actions{grid-template-columns:minmax(0,1fr) 36px}.buyer-home-wishlist-button{width:36px;height:36px}.buyer-home-product-actions .secondary-button{padding:0 8px;font-size:10px}.buyer-home-product-actions .primary-button{min-height:36px;font-size:10px}.buyer-mobile-category-chips{width:calc(100% + 24px);margin-left:-12px;padding:2px 12px 8px;overflow-x:auto;gap:8px;scrollbar-width:none}.buyer-mobile-category-chips::-webkit-scrollbar{display:none}.buyer-mobile-category-chip{min-height:36px;flex:0 0 auto;padding:0 13px;border:1px solid var(--border-color);border-radius:999px;background:var(--bg-panel);color:var(--text-muted);font-size:11px;font-weight:800}.buyer-mobile-category-chip.active{border-color:transparent;background:var(--market-purple);color:#fff}}
        @media(max-width:420px){.buyer-home-hero{grid-template-columns:minmax(0,1fr) 128px;align-items:center;padding:14px;gap:8px}.buyer-home-hero-copy{gap:7px}.buyer-home-hero-label{max-width:100%;padding:6px 8px;font-size:8px}.buyer-home-hero h1{font-size:clamp(26px,8.2vw,34px)}.buyer-home-hero-copy>p:not(.buyer-home-hero-label){font-size:12px;line-height:1.45}.buyer-home-cta-row{width:100%;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:6px}.buyer-home-cta-row .primary-button,.buyer-home-cta-row .secondary-button{min-width:0;min-height:40px;padding:0 6px;font-size:10px;white-space:nowrap}.buyer-home-visual{min-height:190px}.buyer-home-visual-main,.buyer-home-visual-empty{width:128px;height:180px}.buyer-home-visual-caption{right:5px;bottom:5px;left:5px;padding:7px}.buyer-home-visual-caption p,.buyer-home-visual-caption span{display:none}.buyer-home-visual-caption strong{font-size:10px}.buyer-home-product-float{display:none}}
        @media(prefers-reduced-motion:reduce){.buyer-home-category,.buyer-home-wishlist-button,.buyer-home-cta-row .primary-button,.buyer-home-cta-row .secondary-button,.buyer-home-visual-main,.buyer-home-product-float{transition:none!important}}
        .buyer-home-hero{min-height:clamp(390px,39vw,540px);grid-template-columns:minmax(0,.86fr) minmax(0,1.14fr);gap:clamp(28px,5vw,72px);padding:clamp(24px,4.2vw,64px);border:1px solid rgba(117,67,165,.16);border-radius:30px;background:radial-gradient(ellipse at 82% 45%,rgba(201,167,240,.3),transparent 45%),linear-gradient(120deg,#fff 0%,rgba(255,247,252,.97) 48%,rgba(249,242,255,.96) 100%);box-shadow:0 24px 70px rgba(67,36,101,.12)}
        .buyer-home-hero-copy{max-width:none;gap:20px}
        .buyer-home-hero-label{padding:9px 13px;background:rgba(255,255,255,.78);box-shadow:0 7px 20px rgba(91,52,127,.08)}
        .buyer-home-hero h1{max-width:620px;font-size:clamp(36px,4.1vw,62px);line-height:1.02;overflow-wrap:anywhere}
        .buyer-home-hero-copy>p:not(.buyer-home-hero-label){max-width:500px;font-size:clamp(14px,1.25vw,17px)}
        .buyer-home-hero-price{display:flex;align-items:center;gap:10px;color:var(--text-muted);font-size:12px}
        .buyer-home-hero-price strong{color:var(--market-purple);font-size:clamp(17px,1.8vw,22px);font-weight:900}
        .buyer-home-hero-price span{max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .buyer-home-showcase{position:relative;min-width:0;width:100%;aspect-ratio:1.2;min-height:300px;overflow:hidden;border:1px solid rgba(117,67,165,.17);border-radius:25px;background:radial-gradient(ellipse at 50% 42%,rgba(255,255,255,.95),rgba(245,233,255,.92) 72%);box-shadow:0 22px 55px rgba(91,52,127,.17)}
        .buyer-home-showcase>img{width:100%;height:100%;display:block;object-fit:contain;padding:clamp(15px,2.4vw,32px);animation:buyer-home-hero-fade .32s ease both}
        @keyframes buyer-home-hero-fade{from{opacity:.72;transform:scale(1.012)}to{opacity:1;transform:scale(1)}}
        .buyer-home-showcase.custom-image>img{padding:0;object-fit:cover}
        .buyer-home-showcase-fallback{position:absolute;inset:0;display:grid;place-items:center;background:radial-gradient(circle at center,rgba(201,167,240,.3),transparent 65%)}
        .buyer-home-showcase-fallback>span{width:112px;height:112px;display:grid;place-items:center;border:1px solid rgba(117,67,165,.18);border-radius:32px;background:rgba(255,255,255,.8);color:var(--market-purple);box-shadow:0 14px 42px rgba(91,52,127,.14)}
        .buyer-home-showcase-chip{position:absolute;top:15px;left:15px;max-width:calc(100% - 30px);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:8px 11px;border:1px solid rgba(255,255,255,.65);border-radius:999px;background:rgba(255,255,255,.84);color:#5B347F;font-size:10px;font-weight:900;letter-spacing:.08em;text-transform:uppercase;backdrop-filter:blur(12px)}
        .buyer-home-carousel-control{position:absolute;top:50%;width:40px;height:40px;display:grid;place-items:center;transform:translateY(-50%);border:1px solid rgba(255,255,255,.75);border-radius:50%;background:rgba(255,255,255,.9);color:#5B347F;box-shadow:0 5px 16px rgba(40,20,60,.13)}
        .buyer-home-carousel-control:disabled{opacity:.45}
        .buyer-home-carousel-prev{left:12px}.buyer-home-carousel-next{right:12px}
        .buyer-home-carousel-dots{position:absolute;right:0;bottom:15px;left:0;display:flex;justify-content:center;gap:7px}
        .buyer-home-carousel-dot{width:8px;height:8px;padding:0;border:0;border-radius:20px;background:rgba(91,52,127,.32);transition:width .2s ease,background .2s ease}
        .buyer-home-carousel-dot.active{width:23px;background:var(--market-purple)}
        .buyer-home-showcase.custom-image .buyer-home-showcase-fallback{background:rgba(91,52,127,.08)}
        @media(max-width:900px){.buyer-home-hero{grid-template-columns:minmax(0,.9fr) minmax(0,1.1fr);gap:24px;padding:clamp(22px,3vw,34px)}.buyer-home-showcase{min-height:260px}}
        @media(max-width:700px){.buyer-home-hero{grid-template-columns:minmax(0,1fr);gap:20px;min-height:0;padding:20px}.buyer-home-visual{order:-1;min-height:0}.buyer-home-showcase{min-height:0;aspect-ratio:1.45;border-radius:20px}.buyer-home-showcase>img{padding:15px}.buyer-home-hero-copy{gap:12px}.buyer-home-hero h1{font-size:clamp(32px,8vw,46px)}}
        @media(max-width:420px){.buyer-home-hero{grid-template-columns:minmax(0,1fr);gap:15px;padding:14px;border-radius:22px}.buyer-home-showcase{aspect-ratio:1.38;border-radius:17px}.buyer-home-showcase>img{padding:12px}.buyer-home-hero-label{font-size:9px}.buyer-home-hero h1{font-size:clamp(29px,8.5vw,36px)}.buyer-home-cta-row{display:flex;gap:8px}.buyer-home-cta-row .primary-button,.buyer-home-cta-row .secondary-button{min-height:42px;padding:0 12px;font-size:11px}}
        @media(prefers-reduced-motion:reduce){.buyer-home-showcase>img{animation:none!important}.buyer-home-carousel-dot{transition:none!important}}
      `}</style>

      {heroConfig.enabled !== false && (
        <section
          className="buyer-home-hero"
          aria-labelledby="buyer-home-hero-title"
          onMouseEnter={() => setHeroPaused(true)}
          onMouseLeave={() => setHeroPaused(false)}
          onFocusCapture={() => setHeroPaused(true)}
          onBlurCapture={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setHeroPaused(false);
          }}
          onTouchStart={() => setHeroPaused(true)}
          onTouchEnd={() => setHeroPaused(false)}
        >
          <div className="buyer-home-hero-copy">
            <p className="buyer-home-hero-label"><ShoppingBag size={14} /> {heroConfig.title || (heroConfig.mode === "automatic" ? "LATEST FROM HUDUMA SELLERS" : "HUDUMA MARKETPLACE SPOTLIGHT")}</p>
            <h1 id="buyer-home-hero-title">
              {heroItem?.name || (heroConfig.mode === "custom" && heroConfig.title) || "Discover something extraordinary."}
            </h1>
            <p>{heroSubtitle}</p>
            {heroItem && (
              <div className="buyer-home-hero-price">
                <strong>{moneyText(productPrice(heroItem))}</strong>
                <span>{heroItem.category || "Marketplace product"}</span>
              </div>
            )}
            <div className="buyer-home-cta-row">
              <button type="button" className="primary-button" onClick={heroAction}>
                {heroItem ? heroConfig.buttonLabel || "Shop now" : heroConfig.mode === "custom" ? heroConfig.buttonLabel || "Explore" : "Explore Marketplace"}
                <ArrowRight size={15} />
              </button>
              <button type="button" className="secondary-button" onClick={() => go("offers")}>
                Discover Deals
              </button>
            </div>
          </div>
          <div className="buyer-home-visual">
            <div
              className={`buyer-home-showcase${heroConfig.mode === "custom" ? " custom-image" : ""}`}
              role={heroSlides.length > 1 ? "group" : undefined}
              aria-roledescription={heroSlides.length > 1 ? "carousel" : undefined}
              aria-label={heroSlides.length > 1 ? "Latest marketplace products" : undefined}
            >
              {heroImage && !heroImageFailed ? (
                <img
                  key={heroItem?._id || heroImage}
                  src={heroImage}
                  alt={heroItem?.name || ""}
                  loading="eager"
                  fetchPriority="high"
                  onError={() => setFailedHeroImage(heroImage)}
                />
              ) : (
                <div className="buyer-home-showcase-fallback" aria-hidden="true">
                  <span><ShoppingBag size={54} strokeWidth={1.4} /></span>
                </div>
              )}
              {heroItem?.category && <span className="buyer-home-showcase-chip">{heroItem.category}</span>}
              {heroSlides.length > 1 && (
                <>
                  <button
                    className="buyer-home-carousel-control buyer-home-carousel-prev"
                    type="button"
                    aria-label="Show previous featured product"
                    onClick={() => setHeroSlideIndex((index) => (index - 1 + heroSlides.length) % heroSlides.length)}
                  ><ArrowLeft size={17} /></button>
                  <button
                    className="buyer-home-carousel-control buyer-home-carousel-next"
                    type="button"
                    aria-label="Show next featured product"
                    onClick={() => setHeroSlideIndex((index) => (index + 1) % heroSlides.length)}
                  ><ArrowRight size={17} /></button>
                  <div className="buyer-home-carousel-dots" aria-label="Featured product slides">
                    {heroSlides.map((product, index) => (
                      <button
                        key={idOf(product)}
                        type="button"
                        className={`buyer-home-carousel-dot${index === activeHeroSlideIndex ? " active" : ""}`}
                        aria-label={`Show ${product.name}`}
                        aria-current={index === activeHeroSlideIndex ? "true" : undefined}
                        onClick={() => setHeroSlideIndex(index)}
                      />
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </section>
      )}

      {categories.length > 0 && (
        <nav className="buyer-mobile-category-chips" aria-label="Marketplace category filters">
          <button
            type="button"
            className="buyer-mobile-category-chip active"
            onClick={() => go("products")}
          >
            All
          </button>
          {categories.slice(0, 10).map((category) => (
            <button
              type="button"
              className="buyer-mobile-category-chip"
              key={`mobile-category-${category.name}`}
              onClick={() => onSelectCategory(category.name)}
            >
              {category.name}
            </button>
          ))}
        </nav>
      )}

      {homepageError && <p className="buyer-home-inline-error" role="status">{homepageError}</p>}

      <section className="buyer-home-section" aria-labelledby="buyer-shop-categories">
        <div className="buyer-home-section-heading">
          <div>
            <p className="buyer-home-eyebrow">FIND YOUR NEXT FAVORITE</p>
            <h2 id="buyer-shop-categories">Shop by Category</h2>
            <p>Browse the marketplace by the categories available now.</p>
          </div>
        </div>
        {categories.length ? (
          <div className="buyer-home-category-grid">
            {categories.slice(0, 8).map((category) => (
              <button
                type="button"
                className="buyer-home-category"
                key={category.name}
                onClick={() => onSelectCategory(category.name)}
              >
                <span className="buyer-home-category-image">
                  {marketplaceImageSource(category.image)
                    ? <img src={marketplaceImageSource(category.image)} alt="" loading="lazy" />
                    : <Grid2X2 size={20} />}
                </span>
                <strong>{category.name}</strong>
              </button>
            ))}
          </div>
        ) : <p className="buyer-home-empty" role={homepageLoading || (loading && !categories.length) ? "status" : undefined}>
          {homepageLoading || (loading && !categories.length) ? "Loading marketplace categories…" : "No marketplace categories are available yet."}
        </p>}
      </section>

      <BuyerProductCollection
        title="Trending Products"
        description="Ranked from confirmed paid purchases and current Buyer wishlists over the last 90 days."
        products={trendingProducts}
        trending
        loading={trendingLoading}
        error={trendingError}
        onRetry={loadTrending}
        emptyMessage="Trending products will appear once shoppers have generated verified purchase or wishlist activity."
        onAddToCart={onAddToCart}
        onOpenProduct={onOpenProduct}
        wishlistIds={wishlistIds}
        wishlistBusy={wishlistBusy}
        wishlistError={wishlistError}
        onToggleWishlist={onToggleWishlist}
      />

      <BuyerProductCollection
        title="Special Offers"
        description="Current marketplace listings with a published discounted price."
        products={specialOffers}
        loading={homepageLoading || (loading && !specialOffers.length)}
        emptyMessage="There are no discounted marketplace listings right now."
        onAddToCart={onAddToCart}
        onOpenProduct={onOpenProduct}
        wishlistIds={wishlistIds}
        wishlistBusy={wishlistBusy}
        wishlistError=""
        onToggleWishlist={onToggleWishlist}
      />

      <BuyerProductCollection
        title="Featured Products"
        description="Products selected for featuring in the marketplace catalog."
        products={featuredProducts}
        loading={homepageLoading || (loading && !featuredProducts.length)}
        emptyMessage="No products are currently featured."
        onAddToCart={onAddToCart}
        onOpenProduct={onOpenProduct}
        wishlistIds={wishlistIds}
        wishlistBusy={wishlistBusy}
        wishlistError=""
        onToggleWishlist={onToggleWishlist}
      />

      {recommendedProducts.length > 0 && (
        <BuyerProductCollection
          title="Recommended for You"
          description="A selection from the existing marketplace discovery feed and your recently viewed products."
          products={recommendedProducts}
          emptyMessage=""
          onAddToCart={onAddToCart}
          onOpenProduct={onOpenProduct}
          wishlistIds={wishlistIds}
          wishlistBusy={wishlistBusy}
          wishlistError=""
          onToggleWishlist={onToggleWishlist}
        />
      )}

      <section className="buyer-home-section" aria-labelledby="buyer-marketplace-trust">
        <div className="buyer-home-section-heading">
          <div>
            <p className="buyer-home-eyebrow">SHOP WITH CONFIDENCE</p>
            <h2 id="buyer-marketplace-trust">Marketplace Trust &amp; Benefits</h2>
            <p>Tools already available to help you shop and manage your purchases.</p>
          </div>
        </div>
        <div className="buyer-home-trust-grid">
          <article className="buyer-home-trust-card">
            <span><ShoppingBag size={18} /></span>
            <div><h3>Order visibility</h3><p>Review your order status and purchase history from your account.</p></div>
          </article>
          <article className="buyer-home-trust-card">
            <span><Heart size={18} /></span>
            <div><h3>Saved favorites</h3><p>Keep products together in your Buyer wishlist for later.</p></div>
          </article>
          <article className="buyer-home-trust-card">
            <span><LifeBuoy size={18} /></span>
            <div><h3>Customer support</h3><p>Open Help &amp; Support from your account menu when you need assistance.</p></div>
          </article>
        </div>
      </section>

      {error && (
        <div className="commerce-error" role="alert">
          <span>{error}</span>
          <button className="secondary-button" type="button" onClick={loadData}>Retry</button>
        </div>
      )}

      {loading ? (
        <div className="loading-box" role="status">Loading your order activity…</div>
      ) : (
        <>
          <section className="commerce-stats" aria-label="Buyer order summary">
            <CommerceStat label="Total orders" value={orders.length} note="Order history" />
            <CommerceStat label="In progress" value={orders.filter((order) => order.status !== "delivered").length} note="Pending or shipped" />
            <CommerceStat label="Delivered" value={deliveredOrders.length} note="Completed purchases" />
            <CommerceStat label="Delivered order value" value={moneyText(deliveredRevenue)} note="Based on delivered order lines" />
          </section>
          <section className="commerce-panel">
            <div className="commerce-panel-heading">
              <div><h2>Recent orders</h2><p>Your purchase history and current order status.</p></div>
              <button className="secondary-button" onClick={() => go("orders")}>Order history</button>
            </div>
            {orders.length ? (
              <div className="commerce-table-wrap">
                <table className="commerce-table">
                  <thead><tr><th>Product</th><th>Quantity</th><th>Total</th><th>Status</th></tr></thead>
                  <tbody>{orders.slice(0, 5).map((order) => (
                    <tr key={idOf(order)}>
                      <td>{order.productName}{order.variantName && <small className="order-variant">{order.variantName} · SKU {order.sku}</small>}</td>
                      <td>{order.quantity}</td>
                      <td>{moneyText(orderPayableTotal(order))}</td>
                      <td><span className={`commerce-status ${order.status}`}>{order.status}</span></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            ) : <p className="commerce-empty">No orders yet. Browse products to place your first order.</p>}
          </section>
        </>
      )}
    </section>
  );
}

function HomeView({
  user,
  go,
  onSelectCategory,
  onAddToCart,
  onOpenProduct,
  onBannerAction,
}) {
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [homepageData, setHomepageData] = useState(null);
  const [homepageLoading, setHomepageLoading] = useState(true);
  const [homepageError, setHomepageError] = useState("");
  const [trendingProducts, setTrendingProducts] = useState([]);
  const [trendingLoading, setTrendingLoading] = useState(true);
  const [trendingError, setTrendingError] = useState("");
  const [wishlistIds, setWishlistIds] = useState([]);
  const [wishlistBusy, setWishlistBusy] = useState("");
  const [wishlistError, setWishlistError] = useState("");

  const loadData = useCallback(async () => {
    setError("");
    try {
      const [productData, orderData] = await Promise.all([
        api("/products?limit=100"),
        api("/orders"),
      ]);
      setProducts(extractArray(productData));
      setOrders(extractArray(orderData));
    } catch (loadError) {
      setError(loadError.message || "Unable to load marketplace data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(loadData, 0);
    const interval = window.setInterval(loadData, 30_000);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
    };
  }, [loadData]);

  const loadHomepage = useCallback(async () => {
    setHomepageError("");
    try {
      const data = await api("/public/catalog?limit=24");
      setHomepageData(data);
    } catch (loadError) {
      setHomepageError(loadError.message || "Homepage content is temporarily unavailable; showing available catalog items.");
    } finally {
      setHomepageLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role !== "buyer") return undefined;
    const timer = window.setTimeout(loadHomepage, 0);
    const refresh = () => {
      if (document.visibilityState !== "hidden") void loadHomepage();
    };
    const interval = window.setInterval(refresh, 30_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [loadHomepage, user?.role]);

  const loadTrending = useCallback(async () => {
    if (user?.role !== "buyer") return;
    setTrendingLoading(true);
    setTrendingError("");
    try {
      setTrendingProducts(extractArray(await buyerService.getTrendingProducts()));
    } catch (loadError) {
      setTrendingProducts([]);
      setTrendingError(loadError.message || "Trending products could not be loaded.");
    } finally {
      setTrendingLoading(false);
    }
  }, [user?.role]);

  useEffect(() => {
    if (user?.role !== "buyer") return undefined;
    const timer = window.setTimeout(loadTrending, 0);
    const interval = window.setInterval(loadTrending, 5 * 60_000);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
    };
  }, [loadTrending, user?.role]);

  useEffect(() => {
    if (user?.role !== "buyer") return undefined;
    let active = true;
    buyerService.getWishlist()
      .then((data) => {
        if (active) setWishlistIds(extractArray(data).map(idOf));
      })
      .catch((loadError) => {
        if (active) setWishlistError(loadError.message || "Your saved products could not be loaded.");
      });
    return () => { active = false; };
  }, [user?.role]);

  const toggleWishlist = async (product) => {
    const productId = idOf(product);
    const alreadySaved = wishlistIds.some((id) => String(id) === String(productId));
    setWishlistBusy(productId);
    setWishlistError("");
    try {
      if (alreadySaved) {
        await buyerService.removeWishlistItem(productId);
        setWishlistIds((ids) => ids.filter((id) => String(id) !== String(productId)));
      } else {
        await buyerService.addWishlistItem(productId);
        setWishlistIds((ids) => [...ids, productId]);
      }
    } catch (saveError) {
      setWishlistError(saveError.message || "Unable to update your wishlist.");
    } finally {
      setWishlistBusy("");
    }
  };

  const deliveredOrders = orders.filter((order) => order.status === "delivered");
  const pendingOrders = orders.filter((order) => order.status === "pending");
  const serviceCount = products.filter((product) => product.listingType === "service").length;
  const deliveredRevenue = deliveredOrders.reduce(
    (total, order) => total + orderPayableTotal(order),
    0
  );
  const monthlyRevenue = Array.from({ length: 6 }, (_, index) => {
    const month = new Date();
    month.setDate(1);
    month.setMonth(month.getMonth() - (5 - index));
    const monthOrders = deliveredOrders.filter((order) => {
      const date = new Date(order.updatedAt || order.createdAt);
      return date.getFullYear() === month.getFullYear() &&
        date.getMonth() === month.getMonth();
    });
    return {
      label: month.toLocaleString(undefined, { month: "short" }),
      value: monthOrders.reduce(
        (sum, order) => sum + orderPayableTotal(order),
        0
      ),
    };
  });
  const maxRevenue = Math.max(1, ...monthlyRevenue.map((month) => month.value));
  const recentProductIds = readJSON("carebox_recent_products", []);
  const recentlyViewed = recentProductIds
    .map((productId) => products.find((product) => String(idOf(product)) === String(productId)))
    .filter(Boolean)
    .slice(0, 4);
  const recommendations = products
    .filter((product) => product.featured)
    .concat(products.filter((product) => !product.featured))
    .slice(0, 4);
  const featuredProducts = Array.isArray(homepageData?.featuredProducts)
    ? homepageData.featuredProducts
    : products.filter((product) => product.featured).slice(0, 8);
  const specialOffers = Array.isArray(homepageData?.promotionalProducts)
    ? homepageData.promotionalProducts
    : products.filter((product) => Number(product.discountPrice) > 0 && Number(product.discountPrice) < Number(product.price)).slice(0, 8);
  const categories = Array.isArray(homepageData?.categories)
    ? homepageData.categories
    : [...new Set(products.map((product) => String(product.category || "").trim()).filter(Boolean))]
      .sort((left, right) => left.localeCompare(right))
      .map((name) => ({ name, image: "" }));
  const featuredIds = new Set(featuredProducts.map((product) => String(idOf(product))));
  const recommendedProducts = [...recentlyViewed, ...recommendations]
    .filter((product, index, list) =>
      !featuredIds.has(String(idOf(product))) &&
      list.findIndex((item) => String(idOf(item)) === String(idOf(product))) === index
    )
    .slice(0, 4);

  if (user?.role === "buyer") {
    return (
      <BuyerHomePage
        go={go}
        onSelectCategory={onSelectCategory}
        onBannerAction={onBannerAction}
        settings={homepageData?.settings}
        heroProducts={homepageData?.heroProducts}
        heroProduct={homepageData?.heroProduct}
        categories={categories}
        homepageLoading={homepageLoading}
        homepageError={homepageError}
        trendingProducts={trendingProducts}
        trendingLoading={trendingLoading}
        trendingError={trendingError}
        loadTrending={loadTrending}
        featuredProducts={featuredProducts}
        specialOffers={specialOffers}
        recommendedProducts={recommendedProducts}
        onAddToCart={onAddToCart}
        onOpenProduct={onOpenProduct}
        wishlistIds={wishlistIds}
        wishlistBusy={wishlistBusy}
        wishlistError={wishlistError}
        onToggleWishlist={toggleWishlist}
        orders={orders}
        loading={loading}
        error={error}
        loadData={loadData}
        deliveredOrders={deliveredOrders}
        deliveredRevenue={deliveredRevenue}
      />
    );
  }

  return (
    <section className="content-view">
      <PageHeading
        eyebrow={user?.role === "seller" ? "SELLER OVERVIEW" : "SHOPPER OVERVIEW"}
        title={`Welcome back, ${
          user?.name ||
          user?.username ||
          "Huduma Member"
        }`}
        description={user?.role === "seller"
          ? "Browse the admin-managed catalog and review orders assigned to your account."
          : "Track your orders, purchases, and marketplace activity."}
      />

      {error && (
        <div className="commerce-error" role="alert">
          <span>{error}</span>
          <button className="secondary-button" onClick={loadData}>Retry</button>
        </div>
      )}

      {loading ? (
        <div className="loading-box" role="status">Loading live store data…</div>
      ) : (
        <>
          <div className="commerce-stats">
            {user?.role === "seller" ? (
              <>
                <CommerceStat label="Catalog listings" value={products.length} note="Published by Huduma administrators" />
                <CommerceStat label="Services" value={serviceCount} note="Available in the marketplace" />
                <CommerceStat label="Pending orders" value={pendingOrders.length} note="Awaiting fulfillment" />
                <CommerceStat label="Delivered order value" value={moneyText(deliveredRevenue)} note={`${deliveredOrders.length} completed orders`} />
              </>
            ) : (
              <>
                <CommerceStat label="Total orders" value={orders.length} note="Order history" />
                <CommerceStat label="In progress" value={orders.filter((order) => order.status !== "delivered").length} note="Pending or shipped" />
                <CommerceStat label="Delivered" value={deliveredOrders.length} note="Completed purchases" />
                <CommerceStat label="Delivered order value" value={moneyText(deliveredRevenue)} note="Payment status is not linked" />
              </>
            )}
          </div>

          {user?.role === "seller" && (
            <section className="commerce-panel">
              <div className="commerce-panel-heading">
                <div><h2>Sales analytics</h2><p>Delivered order value by month; payment status is not linked</p></div>
                <button className="secondary-button" onClick={() => go("orders")}>View orders</button>
              </div>
              <div className="revenue-chart" aria-label="Revenue for the last six months">
                {monthlyRevenue.map((month) => (
                  <div className="revenue-column" key={month.label}>
                    <strong>{moneyText(month.value)}</strong>
                    <div className="revenue-bar-track">
                      <div className="revenue-bar" style={{ height: `${Math.max(4, month.value / maxRevenue * 100)}%` }} />
                    </div>
                    <span>{month.label}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="commerce-panel">
            <div className="commerce-panel-heading">
              <div><h2>Recent orders</h2><p>Order data refreshes automatically every 30 seconds</p></div>
              <button className="secondary-button" onClick={() => go("orders")}>Order history</button>
            </div>
            {orders.length ? (
              <div className="commerce-table-wrap">
                <table className="commerce-table">
                  <thead><tr><th>Product</th><th>Quantity</th><th>Total</th><th>Status</th></tr></thead>
                  <tbody>{orders.slice(0, 5).map((order) => (
                    <tr key={idOf(order)}>
                      <td>
                        {order.productName}
                        {order.variantName && <small className="order-variant">{order.variantName} · SKU {order.sku}</small>}
                      </td><td>{order.quantity}</td>
                      <td>{moneyText(orderPayableTotal(order))}</td>
                      <td><span className={`commerce-status ${order.status}`}>{order.status}</span></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            ) : <p className="commerce-empty">
              No orders yet. {user?.role === "buyer" ? "Browse products to place your first order." : "New customer orders will appear here."}
            </p>}
          </section>
        </>
      )}

      {!loading && (
        <section className="commerce-panel home-discovery-panel">
          <div className="commerce-panel-heading">
            <div>
              <h2>{recentlyViewed.length ? "Pick up where you left off" : "Featured in the marketplace"}</h2>
              <p>{recentlyViewed.length ? "Your recently viewed listings on this device." : "Real listings currently available in the catalog."}</p>
            </div>
            <button className="secondary-button" onClick={() => go("products")}>Explore catalog</button>
          </div>
          {(recentlyViewed.length ? recentlyViewed : recommendations).length ? (
            <div className="home-discovery-grid">
              {(recentlyViewed.length ? recentlyViewed : recommendations).map((product) => (
                <button className="home-discovery-card" key={idOf(product)} onClick={() => go("products")}>
                  <span className="home-discovery-image">
                    {product.image ? <img src={product.image} alt="" loading="lazy" /> : <Package size={22} />}
                  </span>
                  <span className="home-discovery-copy">
                    <strong>{product.name}</strong>
                    <small>{product.category || "Marketplace"} · {moneyText(productPrice(product))}</small>
                  </span>
                  <ArrowRight size={15} />
                </button>
              ))}
            </div>
          ) : (
            <p className="commerce-empty">The catalog is empty right now. New listings will show here when they are published.</p>
          )}
        </section>
      )}

      <div className="hero-card">
        <UserAvatar
          user={user}
          size={62}
        />
        <div>
          <h2>
            {user?.role === "seller" ? "Huduma Market catalog" : "Huduma Quantum Market"}
          </h2>
          <p>
            {user?.role === "seller"
              ? "Browse goods and services published by administrators, and check any orders assigned to your account."
              : "Discover products and keep track of your purchases."}
          </p>
        </div>
      </div>

      <div className="quick-grid">
        {user?.role !== "buyer" && (
          <button onClick={() => go("community")}>
            <Store size={23} />
            <strong>Showcase</strong>
            <span>Listings &amp; Feed</span>
          </button>
        )}

        <button
          onClick={() => go("products")}
        >
          <Package size={23} />
          <strong>
            Products
          </strong>
          <span>
            Catalog & Items
          </span>
        </button>

        <button
          onClick={() => go("inbox")}
        >
          <MessageSquare
            size={23}
          />
          <strong>
            Messaging
          </strong>
          <span>
            Buyers & Sellers
          </span>
        </button>

        <button
          onClick={() => go("profile")}
        >
          <User size={23} />
          <strong>
            Account
          </strong>
          <span>
            Profile & Store
          </span>
        </button>
        {user?.role === "buyer" && (
          <button onClick={() => go("wishlist")}>
            <Heart size={23} />
            <strong>Wishlist</strong>
            <span>Saved products</span>
          </button>
        )}
      </div>
    </section>
  );
}

/* =========================================================
   PRODUCTS VIEW
   ========================================================= */

function CouponEntry({ items, shippingMethodId, onApplied }) {
  const [code, setCode] = useState('');
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const applyCoupon = async (event) => {
    event.preventDefault();
    if (!code.trim()) {
      setError('Enter a coupon code.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const response = await api('/promotions/validate', {
        method: 'POST',
        body: JSON.stringify({
          code: code.trim(),
          items,
          ...(shippingMethodId ? { shippingMethodId } : {}),
        }),
      });
      setPreview(response.data);
      onApplied(response.data);
    } catch (validationError) {
      setPreview(null);
      onApplied(null);
      setError(validationError.message || 'Unable to validate this coupon.');
    } finally {
      setLoading(false);
    }
  };

  const removeCoupon = () => {
    setCode('');
    setPreview(null);
    setError('');
    onApplied(null);
  };

  return (
    <section className="coupon-entry" aria-label="Coupon code">
      {preview ? (
        <div className="coupon-applied" role="status">
          <div>
            <strong>{preview.code} applied</strong>
            <span>Discount {moneyText(preview.discountAmount)} · Updated total {moneyText(preview.payableTotal)}</span>
          </div>
          <button type="button" className="text-button" onClick={removeCoupon}>Remove</button>
        </div>
      ) : (
        <form onSubmit={applyCoupon}>
          <label htmlFor="checkout-coupon-code">Coupon code</label>
          <div className="coupon-entry-row">
            <input
              id="checkout-coupon-code"
              className="form-input"
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              placeholder="Enter coupon code"
              maxLength={32}
              autoComplete="off"
              disabled={loading}
            />
            <button type="submit" className="secondary-button" disabled={loading || !code.trim()}>
              {loading ? 'Checking…' : 'Apply'}
            </button>
          </div>
        </form>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      <style>{`
        .coupon-entry { display:grid; gap:7px; }
        .coupon-entry form { display:grid; gap:6px; }
        .coupon-entry label,.coupon-applied span { color:var(--text-muted); font-size:13px; }
        .coupon-entry-row,.coupon-applied { display:flex; align-items:center; gap:8px; }
        .coupon-entry-row .form-input { min-width:0; flex:1; }
        .coupon-applied { justify-content:space-between; padding:10px 12px; border:1px solid rgba(91, 52, 127, .25); border-radius:10px; background:rgba(91, 52, 127, .14); }
        .coupon-applied > div { display:grid; gap:4px; min-width:0; }
        .coupon-applied strong { overflow-wrap:anywhere; }
        @media(max-width:480px) { .coupon-entry-row { align-items:stretch; flex-direction:column; } }
      `}</style>
    </section>
  );
}

function ProductsView({
  user,
  notify,
  go,
  onAddToCart,
  compareProductIds,
  onToggleCompare,
  focusCategories = false,
  initialCategory = "All",
  focusProduct = null,
}) {
  const [products, setProducts] =
    useState([]);
  const focusedProductScrollId = useRef("");

  const [loading, setLoading] =
    useState(true);

  const [query, setQuery] =
    useState("");

  const [activeType, setActiveType] = useState("all");
  const [activeCategory, setActiveCategory] = useState(initialCategory);
  const [sortBy, setSortBy] = useState("newest");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [orderQuantities, setOrderQuantities] = useState({});
  const [selectedVariants, setSelectedVariants] = useState({});
  const [wishlistIds, setWishlistIds] = useState([]);
  const [addresses, setAddresses] = useState([]);
  const [shippingMethods, setShippingMethods] = useState([]);
  const [checkoutProduct, setCheckoutProduct] = useState(null);
  const [checkoutQuantity, setCheckoutQuantity] = useState(1);
  const [checkoutAddressId, setCheckoutAddressId] = useState("");
  const [checkoutShippingMethodId, setCheckoutShippingMethodId] = useState("");
  const [couponState, setCouponState] = useState(null);
  const [checkoutError, setCheckoutError] = useState("");
  const [reviewProduct, setReviewProduct] = useState(null);
  const [productReviews, setProductReviews] = useState([]);
  const [reviewEligibility, setReviewEligibility] = useState(null);
  const [reviewSort, setReviewSort] = useState("newest");
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState("");
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState("");
  const [reviewContent, setReviewContent] = useState("");
  const checkoutCouponKey = checkoutProduct
    ? `${idOf(checkoutProduct)}:${checkoutProduct.selectedVariantId || "default"}:${checkoutQuantity}:${checkoutShippingMethodId}`
    : "";
  const appliedCoupon = couponState?.key === checkoutCouponKey ? couponState.value : null;
  const handleCouponApplied = (value) => {
    setCouponState(value ? { key: checkoutCouponKey, value } : null);
  };
  const selectType = (type) => {
    setActiveType(type);
    setActiveCategory("All");
  };

  const loadProducts = useCallback(async () => {
    setError("");
    try {
      const data = await api("/products?limit=100");
      const liveProducts = extractArray(data);
      setProducts(liveProducts);
      writeJSON("carebox_products_cache", liveProducts);
    } catch (loadError) {
      const cachedProducts = readJSON("carebox_products_cache", []);
      setProducts(cachedProducts);
      setError(cachedProducts.length
        ? `Live inventory unavailable. Showing cached catalog: ${loadError.message}`
        : loadError.message || "Unable to load products.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(loadProducts, 0);
    const interval = window.setInterval(loadProducts, 30_000);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
    };
  }, [loadProducts]);

  useEffect(() => {
    if (user?.role !== "buyer") return undefined;
    let active = true;
    Promise.all([
      buyerService.getWishlist(),
      buyerService.getAddresses(),
      api("/shipping/methods"),
    ]).then(([wishlistData, addressData, shippingData]) => {
      if (!active) return;
      setWishlistIds(extractArray(wishlistData).map(idOf));
      const savedAddresses = extractArray(addressData);
      setAddresses(savedAddresses);
      setCheckoutAddressId(savedAddresses.find((address) => address.isDefault)?._id || savedAddresses[0]?._id || "");
      const methods = extractArray(shippingData);
      setShippingMethods(methods);
      setCheckoutShippingMethodId(methods[0]?._id || "");
    }).catch((loadError) => {
      if (active) setError(loadError.message || "Unable to load your saved shopping details.");
    });
    return () => { active = false; };
  }, [user?.role]);

  const focusedProductId = String(idOf(focusProduct));
  const visibleProducts = focusProduct
    ? [
      products.find((item) => String(idOf(item)) === focusedProductId) || focusProduct,
      ...products.filter((item) => String(idOf(item)) !== focusedProductId),
    ]
    : products;
  const categories = [...new Set(
    visibleProducts
      .map((product) => String(product.category || "").trim())
      .filter(Boolean)
  )].sort((a, b) => a.localeCompare(b));

  useEffect(() => {
    if (!focusCategories) return;
    const categoryFilters = document.getElementById("storefront-category-filters");
    categoryFilters?.scrollIntoView?.({ behavior: "smooth", block: "center" });
    categoryFilters?.querySelector("button")?.focus();
  }, [focusCategories]);

  useEffect(() => {
    if (!focusProduct || loading) return;
    const focusId = String(idOf(focusProduct));
    if (!focusId || focusedProductScrollId.current === focusId) return;
    const productCard = document.getElementById(`storefront-product-${focusId}`);
    if (!productCard) return;
    productCard.scrollIntoView?.({ behavior: "smooth", block: "center" });
    productCard.focus();
    focusedProductScrollId.current = focusId;
  }, [focusProduct, loading, products]);

  const filtered = visibleProducts
    .filter((product) =>
      activeType === "all" ||
      String(product.listingType || "goods") === activeType
    )
    .filter((product) =>
      `${product.name || ""} ${product.description || ""} ${product.category || ""}`
        .toLowerCase()
        .includes(query.toLowerCase())
    )
    .filter((product) =>
      activeCategory === "All" ||
      String(product.category || "").toLowerCase() === activeCategory.toLowerCase()
    )
    .sort((a, b) => {
      if (sortBy === "price-low") return Number(a.price) - Number(b.price);
      if (sortBy === "price-high") return Number(b.price) - Number(a.price);
      if (sortBy === "stock-low") return Number(a.stock || 0) - Number(b.stock || 0);
      return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
    });

  const openReviewPanel = async (product, sortOverride) => {
    setReviewProduct(product);
    setReviewLoading(true);
    setReviewError("");
    setProductReviews([]);
    setReviewEligibility(null);
    try {
      const effectiveSort = sortOverride || reviewSort;
      const [reviewData, eligibilityData] = await Promise.all([
        api(`/products/${idOf(product)}/reviews?sort=${effectiveSort}`),
        user?.role === "buyer"
          ? api(`/products/${idOf(product)}/review-eligibility`)
          : Promise.resolve(null),
      ]);
      setProductReviews(extractArray(reviewData));
      setReviewEligibility(eligibilityData);
    } catch (loadError) {
      setReviewError(loadError.message || "Unable to load reviews.");
    } finally {
      setReviewLoading(false);
    }
  };

  const submitReview = async (event) => {
    event.preventDefault();
    if (!reviewProduct) return;
    setBusy(`review:${idOf(reviewProduct)}`);
    setReviewError("");
    try {
      await api(`/products/${idOf(reviewProduct)}/reviews`, {
        method: "POST",
        body: JSON.stringify({
          rating: reviewRating,
          title: reviewTitle,
          content: reviewContent,
        }),
      });
      setReviewTitle("");
      setReviewContent("");
      notify("Review submitted for administrator approval.");
      await openReviewPanel(reviewProduct);
    } catch (submitError) {
      setReviewError(submitError.message || "Unable to submit review.");
    } finally {
      setBusy("");
    }
  };

  const reportReview = async (review) => {
    const reason = window.prompt("Why is this review inappropriate?");
    if (!reason) return;
    setBusy(`report:${idOf(review)}`);
    setReviewError("");
    try {
      await api(`/reviews/${idOf(review)}/report`, {
        method: "POST",
        body: JSON.stringify({ reason }),
      });
      notify("Review reported for administrator review.");
      await openReviewPanel(reviewProduct);
    } catch (reportError) {
      setReviewError(reportError.message || "Unable to report review.");
    } finally {
      setBusy("");
    }
  };

  const openCheckout = (product) => {
    const productId = idOf(product);
    const variantId = product.variants?.length
      ? selectedVariants[productId]
      : null;
    if (product.variants?.length && !variantId) {
      setError("Choose a product variant before checkout.");
      return;
    }
    const quantity = Number(orderQuantities[productId] || 1);
    const availableStock = availableStockFor(product, variantId);
    if (!Number.isInteger(quantity) || quantity < 1 ||
      quantity > availableStock) {
      setError("Choose a whole-number quantity within the available stock.");
      return;
    }
    const recent = readJSON("carebox_recent_products", []);
    writeJSON("carebox_recent_products", [
      productId,
      ...recent.filter((id) => String(id) !== String(productId)),
    ].slice(0, 8));
    setCheckoutProduct({ ...product, selectedVariantId: variantId || null });
    setCheckoutQuantity(quantity);
    setCheckoutError("");
  };

  const toggleWishlist = async (product) => {
    const productId = idOf(product);
    const alreadySaved = wishlistIds.some((id) => String(id) === String(productId));
    setBusy(productId);
    try {
      if (alreadySaved) {
        await buyerService.removeWishlistItem(productId);
        setWishlistIds((ids) => ids.filter((id) => String(id) !== String(productId)));
        notify("Removed from your wishlist");
      } else {
        await buyerService.addWishlistItem(productId);
        setWishlistIds((ids) => [...ids, productId]);
        notify("Saved to your wishlist");
      }
    } catch (wishlistError) {
      setError(wishlistError.message || "Unable to update your wishlist.");
    } finally {
      setBusy("");
    }
  };

  const submitOrder = async () => {
    if (!checkoutProduct) return;
    const productId = idOf(checkoutProduct);
    const variantId = checkoutProduct.selectedVariantId || null;
    const quantity = Number(checkoutQuantity);
    if (!Number.isInteger(quantity) || quantity < 1 ||
      quantity > availableStockFor(checkoutProduct, variantId)) {
      setCheckoutError("Choose a whole-number quantity within the available stock.");
      return;
    }
    const couponCode = appliedCoupon?.code || "";
    const fingerprint = `${productId}:${variantId || "default"}:${quantity}:${checkoutAddressId}:${checkoutShippingMethodId}:${couponCode}`;
    const requestId = checkoutRequestIdFor(fingerprint);
    setBusy(productId);
    setCheckoutError("");
    try {
      await api("/orders", {
        method: "POST",
        body: JSON.stringify({
          productId,
          ...(variantId ? { variantId } : {}),
          quantity,
          requestId,
          ...(checkoutAddressId ? { shippingAddressId: checkoutAddressId } : {}),
          ...(checkoutShippingMethodId ? { shippingMethodId: checkoutShippingMethodId } : {}),
          ...(couponCode ? { couponCode } : {}),
        }),
      });
      clearCheckoutRequestId(fingerprint);
      await loadProducts();
      notify("Order request submitted. Track its status in Orders.");
      setCheckoutProduct(null);
    } catch (orderError) {
      setCheckoutError(orderError.message || "Unable to place order.");
    } finally {
      setBusy("");
    }
  };

  return (
    <section className="content-view storefront-view">
      <style>{`
        .storefront-view .product-rating-summary{display:flex;align-items:center;gap:1px;min-height:18px;border:0;background:none;color:var(--market-purple);padding:0;cursor:pointer;font-size:7px}
        .storefront-view .product-rating-summary strong{color:inherit;margin-left:2px}
        .storefront-view .product-rating-summary span{color:var(--market-muted);margin-left:2px}
      `}</style>
      <PageHeading
        eyebrow="HUDUMA MARKETPLACE"
        title="Shop goods & services"
        description="Browse goods and services published and priced by the Huduma administration."
      />

      <section className="storefront-banner">
        <div className="storefront-banner-copy">
          <span className="storefront-kicker"><ShoppingBag size={14} /> THE HUDUMA MARKET</span>
          <h2>Good finds. Great local businesses.</h2>
          <p>
            The Huduma administration manages listing details, prices, and availability.
          </p>
          <div className="storefront-trust-row" aria-label="Marketplace benefits">
            <span><ShieldCheck size={12} /> Verified marketplace</span>
            <span><Package size={12} /> Quality listings</span>
          </div>
        </div>
        <div className="storefront-banner-actions">
          <button className="storefront-service-button" onClick={() => selectType("service")}>
            Explore services <ArrowRight size={16} />
          </button>
          <span className="storefront-banner-note">Trusted local marketplace</span>
        </div>
        <div className="storefront-decoration" aria-hidden="true">
          <span><Package size={31} /></span>
          <span><Store size={23} /></span>
          <span><ShoppingBag size={18} /></span>
        </div>
      </section>

      {error && (
        <div className="commerce-error" role="alert">
          <span>{error}</span>
          <button className="secondary-button" onClick={loadProducts}>Refresh</button>
        </div>
      )}

      <div className="search-field-large">
        <Search size={17} />
        <input
          value={query}
          onChange={(e) =>
            setQuery(
              e.target.value
            )
          }
          aria-label="Search marketplace listings"
          placeholder="Search products by name, category, or details..."
        />
        <select
          className="commerce-sort"
          aria-label="Sort products"
          value={sortBy}
          onChange={(event) => setSortBy(event.target.value)}
        >
          <option value="newest">Newest</option>
          <option value="price-low">Price: low to high</option>
          <option value="price-high">Price: high to low</option>
        </select>
      </div>

      <div className="storefront-categories" aria-label="Filter by listing type">
        {[
          ["all", "All listings", <Grid2X2 size={13} />],
          ["goods", "Goods", <Package size={13} />],
          ["service", "Services", <Tag size={13} />],
        ].map(([type, label, icon]) => (
          <button
            className={`storefront-category storefront-listing-category${activeType === type ? " active" : ""}`}
            key={type}
            onClick={() => selectType(type)}
            type="button"
            aria-pressed={activeType === type}
          >
            {icon}
            {label}
          </button>
        ))}
      </div>

      <div
        id="storefront-category-filters"
        className="storefront-categories"
        aria-label="Filter products by category"
        tabIndex="-1"
      >
        {["All", ...categories].map((category) => (
          <button
            className={`storefront-category${activeCategory === category ? " active" : ""}`}
            key={category}
            onClick={() => setActiveCategory(category)}
            type="button"
            aria-pressed={activeCategory === category}
          >
            {category}
          </button>
        ))}
        <span className="storefront-result-count">
          {filtered.length} {filtered.length === 1 ? "item" : "items"}
        </span>
        {compareProductIds.length > 0 && (
          <button className="compare-open-button" onClick={() => go("compare")}>
            <Layers size={14} /> Compare {compareProductIds.length}
          </button>
        )}
      </div>

      {loading ? (
        <div className="loading-box" role="status">Loading live store catalog…</div>
      ) : filtered.length ? (
        <div className="product-grid">
          {filtered.map(
            (product) => (
              <article
                className="product-card"
                key={idOf(product)}
                id={`storefront-product-${idOf(product)}`}
                tabIndex={-1}
              >
                <div className="product-image">
                  {product.image ||
                  product.imageUrl ? (
                    <img
                      src={marketplaceImageSource(product.image || product.imageUrl)}
                      alt={
                        product.name ||
                        "Product"
                      }
                    />
                  ) : (
                    <div className="product-image-placeholder">
                      <Package size={32} />
                      <span>Product image coming soon</span>
                    </div>
                  )}
                  <span className={`product-availability${Number(product.stock || 0) < 1 ? " unavailable" : ""}`}>
                    {Number(product.stock || 0) < 1 ? "Sold out" : "Available"}
                  </span>
                  {user?.role === "buyer" && (
                    <button
                      type="button"
                      className={`wishlist-toggle storefront-wishlist-toggle${wishlistIds.some((id) => String(id) === String(idOf(product))) ? " saved" : ""}`}
                      onClick={() => toggleWishlist(product)}
                      disabled={busy === idOf(product)}
                      aria-label={wishlistIds.some((id) => String(id) === String(idOf(product))) ? "Remove from wishlist" : "Save to wishlist"}
                      aria-pressed={wishlistIds.some((id) => String(id) === String(idOf(product)))}
                    >
                      <Heart size={13} />
                    </button>
                  )}
                  {(user?.role === "buyer" || user?.role === "seller") && (
                    <button
                      type="button"
                      className="storefront-contact-button"
                      disabled={busy === idOf(product)}
                      aria-label={product.seller?.role === "admin" ? "Contact Huduma Market" : "Contact seller"}
                      onClick={async () => {
                        const seller = product.seller || product.owner || {};

                        try {
                          await api("/conversations", {
                            method: "POST",
                            body: JSON.stringify({
                              participantId: idOf(seller),
                              productId: idOf(product),
                            }),
                          });

                          notify("Inquiry sent to seller");
                        } catch {
                          notify("Could not contact seller");
                        }
                      }}
                    >
                      <MessageSquare size={12} />
                    </button>
                  )}
                  {user?.role === "buyer" && (
                    <button
                      type="button"
                      className={`compare-toggle storefront-compare-toggle${compareProductIds.some((id) => String(id) === String(idOf(product))) ? " selected" : ""}`}
                      onClick={() => onToggleCompare(product)}
                      aria-label={compareProductIds.some((id) => String(id) === String(idOf(product))) ? "Remove from comparison" : "Compare"}
                      aria-pressed={compareProductIds.some((id) => String(id) === String(idOf(product)))}
                    >
                      <Layers size={12} />
                    </button>
                  )}
                </div>

                <div className="product-info">
                  <span className="product-category-label">
                    {product.listingType === "service" ? "Service" : "Goods"} · {product.category || "Store Item"}
                  </span>

                  <h3>
                    {product.name ||
                      product.title ||
                      "Product"}
                  </h3>

                  <p>
                    {product.description ||
                      "No description provided."}
                  </p>

                  <div className="product-commerce-row">
                    <div className="product-price-row">
                      <strong>{moneyText(productPrice(product))}</strong>
                      {product.discountPrice && <del>{moneyText(product.price)}</del>}
                    </div>
                    <button
                      type="button"
                      className="product-rating-summary"
                      onClick={() => openReviewPanel(product)}
                      aria-label={`View reviews for ${product.name}`}
                    >
                      {[1, 2, 3, 4, 5].map((star) =>
                        <Star key={star} size={8} fill={star <= Math.round(Number(product.ratingAverage || 0)) ? "currentColor" : "none"} />
                      )}
                      <strong>{Number(product.ratingAverage || 0).toFixed(1)}</strong>
                      <span>({Number(product.ratingCount || 0)})</span>
                    </button>
                  </div>

                  <div className="product-stock-seller-row">
                    <span className="product-seller-name">
                      {product.seller?.role === "admin"
                        ? "Listed by Huduma Market"
                        : `Sold by ${product.seller?.name || product.seller?.username || "Huduma Market"}`}
                    </span>
                    <span className={Number(product.stock || 0) <= 5 ? "commerce-stock low" : "commerce-stock"}>
                      {product.variants?.length
                        ? selectedVariants[idOf(product)]
                          ? `${availableStockFor(product, selectedVariants[idOf(product)])} for selected variant`
                          : `${Number(product.stock || 0)} across variants`
                        : Number(product.stock || 0)} {product.listingType === "service" ? "bookings available" : "in stock"}
                    </span>
                  </div>

                  {user?.role === "buyer" && (
                    <>
                    {product.variants?.length > 0 && (
                      <div className="buyer-order-controls has-variants">
                        <label>
                          Variant
                          <select
                            className="form-input"
                            value={selectedVariants[idOf(product)] || ""}
                            onChange={(event) => setSelectedVariants((current) => ({
                              ...current,
                              [idOf(product)]: event.target.value,
                            }))}
                          >
                            <option value="">Choose a variant</option>
                            {product.variants.map((variant) => (
                              <option key={idOf(variant)} value={idOf(variant)} disabled={Number(variant.stock || 0) < 1}>
                                {variant.name} · {variant.sku} · {variant.stock} available
                              </option>
                            ))}
                          </select>
                        </label>
                    </div>
                  )}
                  <div className="buyer-shop-actions">
                    <label className="storefront-quantity-control">
                      <span aria-hidden="true">Qty</span>
                      <input
                        className="form-input"
                        type="number"
                        min="1"
                        max={product.variants?.length
                          ? availableStockFor(product, selectedVariants[idOf(product)])
                          : Number(product.stock || 0)}
                        step="1"
                        value={orderQuantities[idOf(product)] || 1}
                        disabled={availableStockFor(product, selectedVariants[idOf(product)]) < 1}
                        aria-label="Quantity"
                        onChange={(event) => setOrderQuantities({
                          ...orderQuantities,
                          [idOf(product)]: event.target.value,
                        })}
                      />
                    </label>
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={availableStockFor(product, selectedVariants[idOf(product)]) < 1 ||
                          (product.variants?.length > 0 && !selectedVariants[idOf(product)])}
                        onClick={() => onAddToCart(product, Number(orderQuantities[idOf(product)] || 1), selectedVariants[idOf(product)] || null)}
                        aria-label="Add to Cart"
                      >
                        <ShoppingCart size={11} /> <span>Cart</span>
                      </button>
                      <button
                        type="button"
                        className="primary-button"
                        disabled={busy === idOf(product) ||
                          availableStockFor(product, selectedVariants[idOf(product)]) < 1 ||
                          (product.variants?.length > 0 && !selectedVariants[idOf(product)])}
                        onClick={() => openCheckout(product)}
                        aria-label="Buy Now"
                      >
                        {busy === idOf(product) ? "…" : Number(product.stock || 0) < 1 ? "Sold out" : "Buy"}
                      </button>
                  </div>
                    </>
                  )}

                </div>
              </article>
            )
          )}
        </div>
      ) : (
        <EmptyState
          icon={<Package size={30} />}
          title={query || activeCategory !== "All" || activeType !== "all" ? "No matching listings" : "No listings in catalog"}
          description={query || activeCategory !== "All"
            ? "Try another search or choose a different category."
            : "Goods and services published by administrators will appear here when available."}
        />
      )}
      {reviewProduct && (
        <div className="modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setReviewProduct(null);
        }}>
          <section className="modal review-modal" role="dialog" aria-modal="true" aria-labelledby="review-title">
            <style>{`
              .review-modal{max-width:760px}.review-form{display:grid;gap:12px;padding:16px;border:1px solid var(--border-color);border-radius:14px;margin:14px 0}.review-form textarea{min-height:110px;resize:vertical}.review-stars{display:flex;gap:4px;margin-top:6px}.review-stars button{border:0;background:none;color:var(--market-purple);padding:2px;cursor:pointer}.review-notice{margin:12px 0;padding:10px 12px;border-radius:10px;background:rgba(91, 52, 127, .16)}.review-list-head{display:flex;justify-content:space-between;align-items:center;gap:12px;margin:18px 0 10px}.review-list-head select{max-width:160px}.review-card-list{display:grid;gap:10px}.review-card{border:1px solid var(--border-color);border-radius:14px;padding:14px}.review-card-head{display:flex;justify-content:space-between;gap:12px}.review-card-head>div{display:flex;align-items:center;gap:8px}.verified-label{display:inline-flex;align-items:center;gap:3px;color:var(--market-purple);font-size:12px}.review-card-rating{display:flex;align-items:center;gap:3px;color:var(--market-purple);margin:8px 0}.review-card-rating strong{color:inherit;margin-left:4px}.review-card h3{margin:6px 0}.review-card p{line-height:1.6}.review-report-button{border:0;background:none;color:var(--market-purple-deep);padding:0;cursor:pointer}
            `}</style>
            <div className="modal-header">
              <div>
                <span className="eyebrow">CUSTOMER REVIEWS</span>
                <h2 id="review-title">{reviewProduct.name}</h2>
                <p>{Number(reviewProduct.ratingAverage || 0).toFixed(1)} average · {Number(reviewProduct.ratingCount || 0)} approved reviews</p>
              </div>
              <button className="modal-close" onClick={() => setReviewProduct(null)} aria-label="Close reviews"><X size={19} /></button>
            </div>
            {reviewError && <div className="commerce-error" role="alert">{reviewError}</div>}
            {user?.role === "buyer" && reviewEligibility?.eligible && !reviewEligibility?.alreadyReviewed && (
              <form className="review-form" onSubmit={submitReview}>
                <label>Rating
                  <div className="review-stars" role="radiogroup" aria-label="Rating">
                    {[1, 2, 3, 4, 5].map((star) =>
                      <button type="button" key={star} onClick={() => setReviewRating(star)} aria-pressed={reviewRating === star}>
                        <Star size={22} fill={star <= reviewRating ? "currentColor" : "none"} />
                      </button>
                    )}
                  </div>
                </label>
                <label>Review title <input className="form-input" value={reviewTitle} maxLength={120} onChange={(event) => setReviewTitle(event.target.value)} placeholder="Optional summary" /></label>
                <label>Review <textarea className="form-input" value={reviewContent} minLength={3} maxLength={3000} onChange={(event) => setReviewContent(event.target.value)} placeholder="Share your experience..." /></label>
                <button className="primary-button" type="submit" disabled={busy === `review:${idOf(reviewProduct)}`}>Submit review</button>
              </form>
            )}
            {reviewEligibility?.alreadyReviewed && <div className="review-notice">You already submitted a review for this product.</div>}
            {user?.role === "buyer" && reviewEligibility && !reviewEligibility.eligible && <div className="review-notice">A delivered purchase is required to submit a verified review.</div>}
            <div className="review-list-head">
              <strong>Approved reviews</strong>
              <select className="form-input" value={reviewSort} onChange={(event) => {
                const nextSort = event.target.value;
                setReviewSort(nextSort);
                if (reviewProduct) {
                  window.setTimeout(() => openReviewPanel(reviewProduct, nextSort), 0);
                }
              }}>
                <option value="newest">Newest</option>
                <option value="oldest">Oldest</option>
                <option value="rating-low">Lowest rating</option>
              </select>
            </div>
            {reviewLoading ? <div className="loading-box" role="status">Loading reviews…</div> : productReviews.length ? (
              <div className="review-card-list">
                {productReviews.map((review) => (
                  <article className="review-card" key={idOf(review)}>
                    <div className="review-card-head">
                      <div><strong>{review.customer?.name || "Verified customer"}</strong>{review.verifiedPurchase && <span className="verified-label"><Check size={13} /> Verified purchase</span>}</div>
                      <small>{review.createdAt ? new Date(review.createdAt).toLocaleDateString() : ""}</small>
                    </div>
                    <div className="review-card-rating">{[1, 2, 3, 4, 5].map((star) =>
                      <Star key={star} size={15} fill={star <= review.rating ? "currentColor" : "none"} />
                    )}<strong>{review.rating}/5</strong></div>
                    {review.title && <h3>{review.title}</h3>}
                    <p>{review.content}</p>
                    <button type="button" className="review-report-button" disabled={busy === `report:${idOf(review)}`} onClick={() => reportReview(review)}>Report inappropriate review</button>
                  </article>
                ))}
              </div>
            ) : <div className="commerce-empty">No approved reviews yet. Be the first eligible buyer to share one.</div>}
          </section>
        </div>
      )}
      {checkoutProduct && (
        <div className="modal-backdrop checkout-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !busy) setCheckoutProduct(null);
        }}>
          <section className="modal checkout-modal" role="dialog" aria-modal="true" aria-labelledby="checkout-title">
            <div className="modal-header">
              <div>
                <span className="eyebrow">ORDER REQUEST</span>
                <h2 id="checkout-title">Review your order</h2>
                <p>Confirm the listing, quantity, and delivery address.</p>
              </div>
              <button className="modal-close" onClick={() => setCheckoutProduct(null)} aria-label="Close checkout" disabled={Boolean(busy)}>
                <X size={19} />
              </button>
            </div>
            <div className="checkout-summary">
              {checkoutProduct.image ? (
                <img src={checkoutProduct.image} alt="" />
              ) : (
                <span><Package size={25} /></span>
              )}
              <div>
                <strong>{checkoutProduct.name}</strong>
                <small>{checkoutProduct.category || "Marketplace listing"}</small>
                {checkoutProduct.selectedVariantId && (
                  <small>
                    Variant: {checkoutProduct.variants?.find((variant) =>
                      String(idOf(variant)) === String(checkoutProduct.selectedVariantId)
                    )?.name || "Selected"}
                  </small>
                )}
                <b>{moneyText(productPrice(checkoutProduct))} each</b>
              </div>
            </div>
            <div className="checkout-form">
              <label>
                Quantity
                <input
                  className="form-input"
                  type="number"
                  min="1"
                  max={availableStockFor(checkoutProduct, checkoutProduct.selectedVariantId)}
                  step="1"
                  value={checkoutQuantity}
                  onChange={(event) => setCheckoutQuantity(event.target.value)}
                />
              </label>
              {addresses.length > 0 ? (
                <label>
                  Delivery address
                  <select className="form-input" value={checkoutAddressId} onChange={(event) => setCheckoutAddressId(event.target.value)}>
                    {addresses.map((address) => (
                      <option key={address._id} value={address._id}>
                        {address.label || "Address"} · {address.addressLine}, {address.city}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <div className="checkout-address-note">
                  No saved address yet. You can add one now or submit this order request without a delivery address.
                  <button type="button" className="text-button" onClick={() => { setCheckoutProduct(null); go("addresses"); }}>
                    Add delivery address
                  </button>
                </div>
              )}
              <label>
                Shipping method
                <select
                  className="form-input"
                  value={checkoutShippingMethodId}
                  onChange={(event) => setCheckoutShippingMethodId(event.target.value)}
                >
                  <option value="">No shipping method selected · fee quoted later</option>
                  {shippingMethods.map((method) => (
                    <option key={idOf(method)} value={idOf(method)}>
                      {method.name} · {moneyText(method.fee)} · {method.minDeliveryDays}–{method.maxDeliveryDays} days
                    </option>
                  ))}
                </select>
                {!shippingMethods.length && <small>No active shipping methods are configured yet.</small>}
              </label>
              <CouponEntry
                key={checkoutCouponKey}
                items={[{
                  productId: idOf(checkoutProduct),
                  ...(checkoutProduct.selectedVariantId ? { variantId: checkoutProduct.selectedVariantId } : {}),
                  quantity: Number(checkoutQuantity),
                }]}
                shippingMethodId={checkoutShippingMethodId}
                onApplied={handleCouponApplied}
              />
              <div className="checkout-total">
                <span>Items subtotal</span>
                <strong>{moneyText(productPrice(checkoutProduct) * Number(checkoutQuantity || 0))}</strong>
              </div>
              {appliedCoupon && (
                <div className="checkout-total">
                  <span>Coupon {appliedCoupon.code}</span>
                  <strong>−{moneyText(appliedCoupon.discountAmount)}</strong>
                </div>
              )}
              {Number(shippingMethods.find((method) => String(idOf(method)) === String(checkoutShippingMethodId))?.fee || 0) > 0 && (
                <div className="checkout-total">
                  <span>Shipping</span>
                  <strong>{moneyText(shippingMethods.find((method) => String(idOf(method)) === String(checkoutShippingMethodId))?.fee)}</strong>
                </div>
              )}
              <div className="checkout-total">
                <span>Total due</span>
                <strong>{moneyText(appliedCoupon?.payableTotal ?? (
                  productPrice(checkoutProduct) * Number(checkoutQuantity || 0) +
                  Number(shippingMethods.find((method) => String(idOf(method)) === String(checkoutShippingMethodId))?.fee || 0)
                ))}</strong>
              </div>
              <p className="checkout-payment-note">This submits an order request for seller fulfillment. Payment is not collected in this checkout.</p>
              {checkoutError && <p className="form-error" role="alert">{checkoutError}</p>}
              <button className="primary-button full" onClick={submitOrder} disabled={Boolean(busy)}>
                {busy ? "Submitting order…" : "Submit order request"}
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}

function CartView({ cartItems, updateCart, onCheckoutComplete, go, notify }) {
  const [addresses, setAddresses] = useState([]);
  const [addressId, setAddressId] = useState("");
  const [shippingMethods, setShippingMethods] = useState([]);
  const [shippingMethodId, setShippingMethodId] = useState("");
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [couponState, setCouponState] = useState(null);
  const [undoItem, setUndoItem] = useState(null);
  const [savingForLaterId, setSavingForLaterId] = useState("");
  const checkoutLock = useRef(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      buyerService.getAddresses(),
      api("/products?limit=100"),
      api("/shipping/methods"),
    ]).then(([addressData, productData, shippingData]) => {
      if (!active) return;
      const savedAddresses = extractArray(addressData);
      setAddresses(savedAddresses);
      setAddressId(savedAddresses.find((address) => address.isDefault)?._id || savedAddresses[0]?._id || "");
      setProducts(extractArray(productData));
      const methods = extractArray(shippingData);
      setShippingMethods(methods);
      setShippingMethodId(methods[0]?._id || "");
    }).catch((loadError) => {
      if (active) setError(loadError.message || "Unable to refresh your cart details.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const liveCartItems = cartItems.map((item) => {
    const currentProduct = products.find((product) =>
      String(idOf(product)) === String(idOf(item.product))
    );
    const product = currentProduct || item.product;
    const variant = product?.variants?.find((candidate) =>
      String(idOf(candidate)) === String(item.variantId || "")
    ) || null;
    return {
      ...item,
      product,
      variant,
      availableStock: product?.variants?.length
        ? Number(variant?.stock || 0)
        : Number(product?.stock || 0),
      available: Boolean(currentProduct) &&
        (!product?.variants?.length || Boolean(variant)),
    };
  });
  const totalItems = liveCartItems.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  const total = liveCartItems.reduce((sum, item) => productPrice(item.product) * Number(item.quantity || 0), 0);
  const shippingOrderCount = new Set(liveCartItems.map((item) =>
    `${idOf(item.product)}:${item.variantId || "default"}`
  )).size;
  const selectedShippingFee = Number(
    shippingMethods.find((method) => String(idOf(method)) === String(shippingMethodId))?.fee || 0
  );
  const shippingTotal = selectedShippingFee * shippingOrderCount;
  const selectedShippingMethod = shippingMethods.find((method) =>
    String(idOf(method)) === String(shippingMethodId)
  );
  const couponItems = liveCartItems.map((item) => ({
    productId: idOf(item.product),
    ...(item.variantId ? { variantId: item.variantId } : {}),
    quantity: Number(item.quantity),
  }));
  const couponFingerprint = `${couponItems.map((item) =>
    `${item.productId}:${item.variantId || "default"}:${item.quantity}`
  ).sort().join("|")}:${shippingMethodId}`;
  const appliedCoupon = couponState?.key === couponFingerprint ? couponState.value : null;
  const handleCouponApplied = (value) => {
    setCouponState(value ? { key: couponFingerprint, value } : null);
  };

  const changeQuantity = (productId, variantId, quantity) => {
    const nextQuantity = Number(quantity);
    const item = liveCartItems.find((cartItem) =>
      String(idOf(cartItem.product)) === String(productId) &&
      String(cartItem.variantId || '') === String(variantId || '')
    );
    if (!item) return;
    if (!Number.isInteger(nextQuantity) || nextQuantity < 1) return;
    updateCart((items) => items.map((cartItem) =>
      String(idOf(cartItem.product)) === String(productId) &&
        String(cartItem.variantId || '') === String(variantId || '')
        ? { ...cartItem, quantity: Math.min(nextQuantity, item.availableStock || 1), product: item.product }
        : cartItem
    ));
  };

  const removeItem = (productId, variantId) => {
    const itemIndex = cartItems.findIndex((cartItem) =>
      String(idOf(cartItem.product)) === String(productId) &&
      String(cartItem.variantId || "") === String(variantId || "")
    );
    if (itemIndex < 0) return;
    setUndoItem({ item: cartItems[itemIndex], index: itemIndex });
    updateCart((items) => items.filter((item) =>
      String(idOf(item.product)) !== String(productId) ||
      String(item.variantId || "") !== String(variantId || "")
    ));
  };

  const undoRemove = () => {
    if (!undoItem) return;
    updateCart((items) => {
      const restored = [...items];
      restored.splice(Math.min(undoItem.index, restored.length), 0, undoItem.item);
      return restored;
    });
    setUndoItem(null);
  };

  const saveForLater = async (productId, variantId) => {
    const key = `${productId}:${variantId || "default"}`;
    if (savingForLaterId) return;
    setSavingForLaterId(key);
    setError("");
    try {
      await buyerService.addWishlistItem(productId);
      updateCart((items) => items.filter((item) =>
        String(idOf(item.product)) !== String(productId) ||
        String(item.variantId || "") !== String(variantId || "")
      ));
      setUndoItem(null);
      notify("Saved to your wishlist");
    } catch (saveError) {
      setError(saveError.message || "Unable to save this product to your wishlist.");
    } finally {
      setSavingForLaterId("");
    }
  };

  const changeVariant = (productId, oldVariantId, nextVariantId) => {
    const item = liveCartItems.find((cartItem) =>
      String(idOf(cartItem.product)) === String(productId) &&
      String(cartItem.variantId || '') === String(oldVariantId || '')
    );
    if (!item || !nextVariantId) return;
    const nextVariant = item.product.variants.find((candidate) =>
      String(idOf(candidate)) === String(nextVariantId)
    );
    if (!nextVariant) return;
    updateCart((items) => items.map((cartItem) =>
      String(idOf(cartItem.product)) === String(productId) &&
        String(cartItem.variantId || '') === String(oldVariantId || '')
        ? {
          ...cartItem,
          variantId: nextVariantId,
          quantity: Math.min(Number(cartItem.quantity || 1), Number(nextVariant.stock || 1)),
          product: item.product,
        }
        : cartItem
    ));
  };

  const checkout = async () => {
    if (checkoutLock.current) return;
    if (!liveCartItems.length) return;
    if (liveCartItems.some((item) => !item.available || Number(item.quantity) > item.availableStock)) {
      setError("Remove unavailable listings or adjust quantities to the current stock before checkout.");
      return;
    }
    checkoutLock.current = true;
    setSubmitting(true);
    setError("");
    const items = liveCartItems.map((item) => ({
      productId: idOf(item.product),
      ...(item.variantId ? { variantId: item.variantId } : {}),
      quantity: Number(item.quantity),
    }));
    const couponCode = appliedCoupon?.code || "";
    const fingerprint = `${items.map((item) =>
      `${item.productId}:${item.variantId || "default"}:${item.quantity}`
    ).sort().join("|")}:${addressId}:${shippingMethodId}:${couponCode}`;
    try {
      await api("/orders/checkout", {
        method: "POST",
        body: JSON.stringify({
          items,
          requestId: checkoutRequestIdFor(fingerprint),
          ...(addressId ? { shippingAddressId: addressId } : {}),
          ...(shippingMethodId ? { shippingMethodId } : {}),
          ...(couponCode ? { couponCode } : {}),
        }),
      });
      clearCheckoutRequestId(fingerprint);
      onCheckoutComplete();
    } catch (checkoutError) {
      setError(checkoutError.message || "Unable to submit your cart.");
    } finally {
      checkoutLock.current = false;
      setSubmitting(false);
    }
  };

  return (
    <section className="content-view cart-view">
      <PageHeading
        eyebrow="YOUR SHOPPING BAG"
        title="My Shopping Cart"
        description={`${totalItems} ${totalItems === 1 ? "item" : "items"} selected · Review your items before placing your order request.`}
        action={<button type="button" className="secondary-button cart-continue" onClick={() => go("products")}><ArrowLeft size={15} /> Continue shopping</button>}
      />
      {error && <div className="commerce-error" role="alert"><span>{error}</span><button className="secondary-button" onClick={() => setError("")}>Dismiss</button></div>}
      {loading ? (
        <div className="cart-loading" role="status" aria-label="Refreshing your cart">
          <div className="cart-loading-card" /><div className="cart-loading-card" /><div className="cart-loading-summary" />
          <span>Refreshing your cart…</span>
        </div>
      ) : liveCartItems.length ? (
        <div className="cart-layout">
          <section className="commerce-panel cart-items-panel">
            <div className="commerce-panel-heading">
              <div><h2>Your items <span className="cart-count-pill">{totalItems}</span></h2><p>Availability is checked against the latest marketplace listings.</p></div>
              <button className="text-button danger-text" onClick={() => { setUndoItem(null); updateCart([]); }} disabled={!liveCartItems.length}>Clear cart</button>
            </div>
            <div className="cart-items-list">
              {liveCartItems.map(({ product, quantity, variantId, variant, available, availableStock }) => (
                <article className={`cart-item${available ? "" : " unavailable"}`} key={`${idOf(product)}:${variantId || 'default'}`}>
                  <span className="cart-item-image">
                    {product?.image ? <img src={product.image} alt={product?.name || "Product"} loading="lazy" /> : <Package size={23} />}
                  </span>
                  <div className="cart-item-details">
                    <strong>{product?.name || "Unavailable listing"}</strong>
                    <small>{[product?.brand || product?.brandName, product?.category || "Marketplace", product?.listingType === "service" ? "Service" : "Goods"].filter(Boolean).join(" · ")}</small>
                    {variant && <small className="cart-variant">{variant.name}{variant.sku ? ` · SKU ${variant.sku}` : ""}</small>}
                    <div className="cart-price-line">
                      <b>{moneyText(productPrice(product))}</b>
                      {Number(product?.price) > productPrice(product) && (
                        <>
                          <del>{moneyText(product.price)}</del>
                          <span className="cart-discount">{Math.round((1 - productPrice(product) / Number(product.price)) * 100)}% off</span>
                        </>
                      )}
                    </div>
                    {!available
                      ? <span className="cart-unavailable-note">{product?.variants?.length ? 'Choose an available variant' : 'No longer available'}</span>
                      : Number(quantity) > availableStock
                        ? <span className="cart-unavailable-note">Only {availableStock} available</span>
                        : Number(availableStock) < 1
                          ? <span className="cart-unavailable-note">Out of stock</span>
                          : <span className="cart-stock-note"><span aria-hidden="true" /> In stock · {availableStock} available</span>}
                    {product?.variants?.length > 0 && (
                      <select
                        className="form-input"
                        aria-label={`Choose a variant for ${product.name}`}
                        value={variantId || ''}
                        onChange={(event) => changeVariant(idOf(product), variantId, event.target.value)}
                      >
                        <option value="">Choose a variant</option>
                        {product.variants.map((candidate) => (
                          <option key={idOf(candidate)} value={idOf(candidate)} disabled={Number(candidate.stock || 0) < 1}>
                            {candidate.name} · {candidate.stock} available
                          </option>
                        ))}
                      </select>
                    )}
                    <button
                      type="button"
                      className="cart-save-later"
                      onClick={() => saveForLater(idOf(product), variantId)}
                      disabled={Boolean(savingForLaterId)}
                    >
                      <Heart size={14} />
                      {savingForLaterId === `${idOf(product)}:${variantId || "default"}` ? "Saving…" : "Save for later"}
                    </button>
                    <button className="cart-remove cart-remove-mobile" onClick={() => removeItem(idOf(product), variantId)} aria-label={`Remove ${product?.name || "listing"} from cart`}>
                      <Trash2 size={15} /> Remove
                    </button>
                  </div>
                  <label className="cart-quantity">
                    <span>Quantity</span>
                    <span className="cart-quantity-control">
                      <button type="button" aria-label={`Decrease quantity of ${product?.name || "listing"}`} disabled={!available || Number(quantity) <= 1} onClick={() => changeQuantity(idOf(product), variantId, Number(quantity) - 1)}><Minus size={14} /></button>
                      <input
                        className="form-input"
                        type="number"
                        min="1"
                        max={availableStock || 1}
                        value={quantity}
                        disabled={!available || availableStock < 1}
                        aria-label={`Quantity of ${product?.name || "listing"}`}
                        onChange={(event) => changeQuantity(idOf(product), variantId, event.target.value)}
                      />
                      <button type="button" aria-label={`Increase quantity of ${product?.name || "listing"}`} disabled={!available || Number(quantity) >= availableStock} onClick={() => changeQuantity(idOf(product), variantId, Number(quantity) + 1)}><Plus size={14} /></button>
                    </span>
                  </label>
                  <strong className="cart-line-total">{moneyText(productPrice(product) * Number(quantity || 0))}</strong>
                  <button className="cart-remove cart-remove-desktop" onClick={() => removeItem(idOf(product), variantId)} aria-label={`Remove ${product?.name || "listing"} from cart`}>
                    <Trash2 size={16} />
                  </button>
                </article>
              ))}
            </div>
            {undoItem && <div className="cart-undo" role="status"><span>Item removed from your cart.</span><button type="button" onClick={undoRemove}>Undo</button></div>}
          </section>

          <aside className="commerce-panel cart-checkout-panel">
            <div className="commerce-panel-heading"><div><h2>Order summary</h2><p>Review your order before continuing.</p></div></div>
            {addresses.length > 0 ? (
              <label className="cart-address-select">
                Delivery address
                <select className="form-input" value={addressId} onChange={(event) => setAddressId(event.target.value)}>
                  {addresses.map((address) => <option key={address._id} value={address._id}>{address.label || "Address"} · {address.addressLine}, {address.city}</option>)}
                </select>
              </label>
            ) : (
              <p className="checkout-address-note">You have no saved delivery address. You may add one in account settings or continue without one.</p>
            )}
            <label className="cart-address-select">
              Shipping method
              <select className="form-input" value={shippingMethodId} onChange={(event) => setShippingMethodId(event.target.value)}>
                <option value="">No shipping method selected · fee quoted later</option>
                {shippingMethods.map((method) => (
                  <option key={idOf(method)} value={idOf(method)}>
                    {method.name} · {moneyText(method.fee)} · {method.minDeliveryDays}–{method.maxDeliveryDays} days
                  </option>
                ))}
              </select>
              {!shippingMethods.length && <small>No active shipping methods are configured yet.</small>}
            </label>
            {selectedShippingMethod && <div className="cart-delivery-estimate"><span><ShieldCheck size={17} /> Estimated delivery</span><strong>{selectedShippingMethod.minDeliveryDays}–{selectedShippingMethod.maxDeliveryDays} days</strong></div>}
            <CouponEntry
              key={couponFingerprint}
              items={couponItems}
              shippingMethodId={shippingMethodId}
              onApplied={handleCouponApplied}
            />
            <div className="cart-total-row"><span>Subtotal · {totalItems} {totalItems === 1 ? "item" : "items"}</span><strong>{moneyText(total)}</strong></div>
            <div className="cart-total-row"><span>Shipping · {shippingOrderCount} {shippingOrderCount === 1 ? "order line" : "order lines"}</span><strong>{moneyText(shippingTotal)}</strong></div>
            {appliedCoupon && <div className="cart-total-row cart-savings-row"><span>Coupon · {appliedCoupon.code}</span><strong>−{moneyText(appliedCoupon.discountAmount)}</strong></div>}
            <div className="cart-total-row cart-grand-total"><span>Estimated total</span><strong>{moneyText(appliedCoupon?.payableTotal ?? (total + shippingTotal))}</strong></div>
            <p className="checkout-payment-note">This places order requests with marketplace sellers. Payment is not collected at this step.</p>
            <div className="cart-checkout-trust"><ShieldCheck size={16} /><span>Stock and prices are rechecked before order submission</span></div>
            <button className="primary-button full cart-primary-action" onClick={checkout} disabled={submitting || liveCartItems.some((item) => !item.available || Number(item.quantity) > item.availableStock)}>
              {submitting ? "Submitting order requests…" : "Proceed to Checkout"}
            </button>
          </aside>
          <div className="cart-mobile-checkout">
            <div><span>Estimated total</span><strong>{moneyText(appliedCoupon?.payableTotal ?? (total + shippingTotal))}</strong></div>
            <button className="primary-button" onClick={checkout} disabled={submitting || liveCartItems.some((item) => !item.available || Number(item.quantity) > item.availableStock)}>
              {submitting ? "Submitting…" : "Proceed to Checkout"}
            </button>
          </div>
        </div>
      ) : (
        <>
          {undoItem && <div className="cart-undo cart-empty-undo" role="status"><span>Item removed from your cart.</span><button type="button" onClick={undoRemove}>Undo</button></div>}
          <EmptyState
            icon={<ShoppingCart size={29} />}
            title="Your cart is waiting for something amazing."
            description="Discover something you'll love and it will be waiting here when you're ready."
            action={<button className="primary-button" onClick={() => go("products")}><Search size={16} /> Explore Products</button>}
          />
        </>
      )}
    </section>
  );
}

function ComparisonView({ productIds, onToggleCompare, go }) {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api("/products?limit=100").then((data) => {
      if (active) {
        const catalog = extractArray(data);
        setProducts(productIds
          .map((productId) => catalog.find((product) => String(idOf(product)) === String(productId)))
          .filter(Boolean));
      }
    }).catch((loadError) => {
      if (active) setError(loadError.message || "Unable to load products for comparison.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [productIds]);

  return (
    <section className="content-view">
      <PageHeading
        eyebrow="SHOPPING TOOLS"
        title="Compare products"
        description="Compare current catalog details side by side before you decide."
        action={<button className="secondary-button" onClick={() => go("products")}><Search size={15} /> Browse catalog</button>}
      />
      {error && <div className="commerce-error" role="alert">{error}</div>}
      {loading ? (
        <div className="loading-box" role="status">Loading comparison…</div>
      ) : products.length ? (
        <div className="commerce-panel compare-panel">
          <div className="compare-grid">
            <div className="compare-label-column">
              <strong>Product</strong>
              <span>Name</span><span>Price</span><span>Type</span><span>Category</span><span>Availability</span><span>Seller</span><span>Description</span>
            </div>
            {products.map((product) => (
              <article className="compare-product-column" key={idOf(product)}>
                <button className="compare-remove" onClick={() => onToggleCompare(product)} aria-label={`Remove ${product.name} from comparison`}><X size={15} /></button>
                <span className="compare-product-image">{product.image ? <img src={product.image} alt="" /> : <Package size={22} />}</span>
                <strong>{product.name}</strong>
                <b>{moneyText(productPrice(product))}</b>
                <span>{product.listingType === "service" ? "Service" : "Goods"}</span>
                <span>{product.category || "Marketplace"}</span>
                <span>{Number(product.stock || 0) > 0 ? `${product.stock} available` : "Unavailable"}</span>
                <span>{product.seller?.name || product.seller?.username || "Huduma Market"}</span>
                <p>{product.description || "No description provided."}</p>
              </article>
            ))}
          </div>
        </div>
      ) : (
        <EmptyState
          icon={<Layers size={29} />}
          title="Choose products to compare"
          description="Select up to four products from the catalog to see their price, type, availability, and details together."
          action={<button className="primary-button" onClick={() => go("products")}><Search size={16} /> Browse products</button>}
        />
      )}
    </section>
  );
}

function WishlistView({ notify, go }) {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [removingId, setRemovingId] = useState("");

  const loadWishlist = useCallback(async () => {
    setError("");
    try {
      const data = await buyerService.getWishlist();
      setProducts(extractArray(data));
    } catch (loadError) {
      setError(loadError.message || "Unable to load your wishlist.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(loadWishlist, 0);
    return () => window.clearTimeout(timer);
  }, [loadWishlist]);

  const removeProduct = async (product) => {
    const productId = idOf(product);
    setRemovingId(productId);
    try {
      await buyerService.removeWishlistItem(productId);
      setProducts((current) => current.filter((item) => String(idOf(item)) !== String(productId)));
      notify("Removed from your wishlist");
    } catch (removeError) {
      setError(removeError.message || "Unable to remove this product.");
    } finally {
      setRemovingId("");
    }
  };

  return (
    <section className="content-view">
      <PageHeading
        eyebrow="YOUR SAVED FINDS"
        title="Wishlist"
        description="Your saved products are private to your account and available whenever you return."
        action={<button className="primary-button" onClick={() => go("products")}><ShoppingBag size={16} /> Explore products</button>}
      />
      {error && <div className="commerce-error" role="alert"><span>{error}</span><button className="secondary-button" onClick={loadWishlist}>Retry</button></div>}
      {loading ? (
        <div className="loading-box" role="status">Loading your saved products…</div>
      ) : products.length ? (
        <div className="wishlist-grid">
          {products.map((product) => (
            <article className="wishlist-card" key={idOf(product)}>
              <button className="wishlist-product-main" onClick={() => go("products")}>
                <span className="wishlist-product-image">
                  {product.image ? <img src={product.image} alt="" loading="lazy" /> : <Package size={23} />}
                </span>
                <span className="wishlist-product-copy">
                  <strong>{product.name}</strong>
                  <small>{product.category || "Marketplace"} · {product.listingType === "service" ? "Service" : "Goods"}</small>
                  <b>{moneyText(productPrice(product))}</b>
                  <span>{Number(product.stock || 0) > 0 ? `${product.stock} available` : "Currently unavailable"}</span>
                </span>
                <ArrowRight size={16} />
              </button>
              <button className="wishlist-remove" onClick={() => removeProduct(product)} disabled={removingId === idOf(product)}>
                <Heart size={15} fill="currentColor" />
                {removingId === idOf(product) ? "Removing…" : "Remove"}
              </button>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<Heart size={29} />}
          title="Your wishlist is ready"
          description="Save products from the catalog to keep your favorite finds close."
          action={<button className="primary-button" onClick={() => go("products")}><Search size={16} /> Browse the catalog</button>}
        />
      )}
    </section>
  );
}

function AddressesView({ notify }) {
  const emptyAddress = {
    label: "Home",
    recipientName: "",
    phone: "",
    addressLine: "",
    city: "",
    county: "",
    isDefault: false,
  };
  const [addresses, setAddresses] = useState([]);
  const [form, setForm] = useState(emptyAddress);
  const [editingId, setEditingId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const loadAddresses = useCallback(async () => {
    setError("");
    try {
      const data = await buyerService.getAddresses();
      setAddresses(extractArray(data));
    } catch (loadError) {
      setError(loadError.message || "Unable to load your delivery addresses.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(loadAddresses, 0);
    return () => window.clearTimeout(timer);
  }, [loadAddresses]);

  const resetForm = () => {
    setForm(emptyAddress);
    setEditingId("");
  };

  const saveAddress = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const data = editingId
        ? await buyerService.updateAddress(editingId, form)
        : await buyerService.createAddress(form);
      setAddresses(extractArray(data));
      resetForm();
      notify(editingId ? "Delivery address updated" : "Delivery address saved");
    } catch (saveError) {
      setError(saveError.message || "Unable to save this delivery address.");
    } finally {
      setSaving(false);
    }
  };

  const editAddress = (address) => {
    setForm({
      label: address.label || "",
      recipientName: address.recipientName || "",
      phone: address.phone || "",
      addressLine: address.addressLine || "",
      city: address.city || "",
      county: address.county || "",
      isDefault: Boolean(address.isDefault),
    });
    setEditingId(address._id);
  };

  const setDefault = async (address) => {
    try {
      const data = await buyerService.updateAddress(address._id, { ...address, isDefault: true });
      setAddresses(extractArray(data));
      notify("Default delivery address updated");
    } catch (updateError) {
      setError(updateError.message || "Unable to update your default address.");
    }
  };

  const removeAddress = async (address) => {
    if (!window.confirm(`Remove the ${address.label || "selected"} delivery address?`)) return;
    try {
      const data = await buyerService.removeAddress(address._id);
      setAddresses(extractArray(data));
      if (editingId === address._id) resetForm();
      notify("Delivery address removed");
    } catch (removeError) {
      setError(removeError.message || "Unable to remove this address.");
    }
  };

  return (
    <section className="content-view">
      <PageHeading
        eyebrow="CHECKOUT PREFERENCES"
        title="Delivery addresses"
        description="Manage the addresses saved to your account for future order requests."
      />
      {error && <div className="commerce-error" role="alert"><span>{error}</span><button className="secondary-button" onClick={loadAddresses}>Retry</button></div>}
      <div className="address-layout">
        <section className="commerce-panel address-list-panel">
          <div className="commerce-panel-heading">
            <div><h2>Saved addresses</h2><p>{addresses.length} of 10 addresses saved</p></div>
          </div>
          {loading ? (
            <div className="loading-box" role="status">Loading addresses…</div>
          ) : addresses.length ? (
            <div className="address-list">
              {addresses.map((address) => (
                <article className="address-card" key={address._id}>
                  <div className="address-card-top">
                    <span className="address-icon"><MapPin size={18} /></span>
                    <div><strong>{address.label || "Delivery address"}</strong>{address.isDefault && <span className="address-default-badge">Default</span>}</div>
                  </div>
                  <p>{address.recipientName} · {address.phone}</p>
                  <p>{address.addressLine}, {address.city}, {address.county}</p>
                  <div className="address-actions">
                    {!address.isDefault && <button className="text-button" onClick={() => setDefault(address)}>Set as default</button>}
                    <button className="text-button" onClick={() => editAddress(address)}>Edit</button>
                    <button className="text-button danger-text" onClick={() => removeAddress(address)}>Remove</button>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <p className="commerce-empty">No delivery addresses saved yet. Add one to make checkout faster.</p>
          )}
        </section>

        <form className="commerce-panel address-form" onSubmit={saveAddress}>
          <div className="commerce-panel-heading">
            <div><h2>{editingId ? "Edit address" : "Add an address"}</h2><p>Only you can view and manage your saved addresses.</p></div>
          </div>
          <label>Address label<input className="form-input" maxLength="40" value={form.label} onChange={(event) => setForm({ ...form, label: event.target.value })} placeholder="Home, Office…" /></label>
          <label>Recipient name<input className="form-input" required maxLength="120" value={form.recipientName} onChange={(event) => setForm({ ...form, recipientName: event.target.value })} autoComplete="name" /></label>
          <label>Phone number<input className="form-input" required maxLength="20" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} autoComplete="tel" /></label>
          <label>Street / building<input className="form-input" required maxLength="200" value={form.addressLine} onChange={(event) => setForm({ ...form, addressLine: event.target.value })} autoComplete="street-address" /></label>
          <div className="address-city-grid">
            <label>City / town<input className="form-input" required maxLength="80" value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} autoComplete="address-level2" /></label>
            <label>County<input className="form-input" required maxLength="80" value={form.county} onChange={(event) => setForm({ ...form, county: event.target.value })} autoComplete="address-level1" /></label>
          </div>
          <label className="address-default-toggle"><input type="checkbox" checked={form.isDefault} onChange={(event) => setForm({ ...form, isDefault: event.target.checked })} /> Set as my default address</label>
          <div className="address-form-actions">
            {editingId && <button type="button" className="secondary-button" onClick={resetForm}>Cancel</button>}
            <button type="submit" className="primary-button" disabled={saving || (!editingId && addresses.length >= 10)}>
              <Save size={16} /> {saving ? "Saving…" : editingId ? "Save changes" : "Save address"}
            </button>
          </div>
          {!editingId && addresses.length >= 10 && <small className="address-limit-note">Remove an address before adding another.</small>}
        </form>
      </div>
    </section>
  );
}

/* =========================================================
   ORDERS VIEW
   ========================================================= */

function OrdersView({ user, notify }) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortOrder, setSortOrder] = useState("newest");
  const [busy, setBusy] = useState("");
  const [paymentOrder, setPaymentOrder] = useState(null);

  const loadOrders = useCallback(async () => {
    setError("");
    try {
      const data = await api("/orders");
      setOrders(extractArray(data));
    } catch (loadError) {
      setError(loadError.message || "Unable to load orders.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(loadOrders, 0);
    const interval = window.setInterval(loadOrders, 30_000);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
    };
  }, [loadOrders]);

  const updateStatus = async (order, status) => {
    const orderId = idOf(order);
    setBusy(orderId);
    setError("");
    try {
      await sellerService.updateOrderStatus(orderId, status);
      await loadOrders();
      notify(`Order marked ${status}`);
    } catch (updateError) {
      setError(updateError.message || "Unable to update order status.");
    } finally {
      setBusy("");
    }
  };

  const visibleOrders = orders
    .filter((order) => statusFilter === "all" || order.status === statusFilter)
    .sort((a, b) => {
      const difference = new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
      return sortOrder === "newest" ? difference : -difference;
    });

  return (
    <section className="content-view">
      <PageHeading
        eyebrow={user?.role === "seller" ? "FULFILLMENT" : "PURCHASE HISTORY"}
        title={user?.role === "seller" ? "Customer orders" : "Your orders"}
        description={user?.role === "seller"
          ? "Review incoming orders and move them through fulfillment."
          : "Follow each purchase from pending through delivery."}
      />

      {error && <div className="commerce-error" role="alert">
        <span>{error}</span><button className="secondary-button" onClick={loadOrders}>Retry</button>
      </div>}

      <div className="commerce-filters">
        <label>
          Status
          <select className="form-input" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="all">All statuses</option>
            <option value="pending">Pending</option>
            <option value="processing">Processing</option>
            <option value="shipped">Shipped</option>
            <option value="delivered">Delivered</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </label>
        <label>
          Sort
          <select className="form-input" value={sortOrder} onChange={(event) => setSortOrder(event.target.value)}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
        </label>
      </div>

      {loading ? (
        <div className="loading-box" role="status">Loading order history…</div>
      ) : visibleOrders.length ? (
        <div className="commerce-panel commerce-table-wrap">
          <table className="commerce-table">
            <thead>
              <tr>
                <th>Order</th><th>{user?.role === "seller" ? "Buyer" : "Seller"}</th>
                <th>Quantity</th><th>Total</th><th>Placed</th><th>Status</th><th>Payment</th>
                <th>Shipping</th><th>Tracking & delivery</th>
                {user?.role === "seller" && <th>Fulfillment</th>}
                {user?.role === "buyer" && <th>Action</th>}
              </tr>
            </thead>
            <tbody>{visibleOrders.map((order) => {
              const shippingStatus = order.shippingStatus && order.shippingStatus !== "pending"
                ? order.shippingStatus
                : ({ shipped: "dispatched", delivered: "delivered", cancelled: "cancelled" }[order.status] || "pending");
              return (
              <tr key={idOf(order)}>
                <td>
                  {order.productName}
                  {order.variantName && <small className="order-variant">{order.variantName} · SKU {order.sku}</small>}
                </td>
                <td>{user?.role === "seller"
                  ? order.buyer?.name || order.buyer?.email || "Buyer"
                  : order.seller?.name || order.seller?.email || "Store"}</td>
                <td>{order.quantity}</td>
                <td>{moneyText(orderPayableTotal(order))}</td>
                <td>{order.createdAt ? new Date(order.createdAt).toLocaleDateString() : "—"}</td>
                <td><span className={`commerce-status ${order.status}`}>{order.status}</span></td>
                <td><span className="commerce-status">{order.paymentStatus || "unpaid"}</span></td>
                <td>
                  <span className={`commerce-status ${shippingStatus}`}>{shippingStatus.replace(/_/g, " ")}</span>
                  <small>{order.shippingMethodName || "Method to be confirmed"}</small>
                  <small>Shipping {moneyText(order.shippingFee)}</small>
                  {order.couponCode && <small>{order.couponCode} · −{moneyText(order.discountAmount)}</small>}
                </td>
                <td>
                  {order.trackingNumber && <strong>{order.trackingNumber}</strong>}
                  {order.estimatedDeliveryAt && <small>Estimated {new Date(order.estimatedDeliveryAt).toLocaleDateString()}</small>}
                  {order.shippingHistory?.length > 0 ? (
                    <details>
                      <summary>Shipping history ({order.shippingHistory.length})</summary>
                      <ol>
                        {order.shippingHistory.slice().reverse().map((entry, index) => (
                          <li key={`${entry.at}-${index}`}>
                            {entry.at ? new Date(entry.at).toLocaleString() : "—"} · {String(entry.status || "update").replace(/_/g, " ")}
                            {entry.note ? ` · ${entry.note}` : ""}
                          </li>
                        ))}
                      </ol>
                    </details>
                  ) : <span className="commerce-empty">No tracking updates yet</span>}
                </td>
                {user?.role === "seller" && (
                  <td>
                    {["cancelled", "delivered"].includes(order.status) ? (
                      <span className="commerce-empty">Complete</span>
                    ) : order.paymentStatus !== "paid" ? (
                      <span className="commerce-empty">
                        {order.paymentStatus === "pending" ? "Payment pending" : "Awaiting payment confirmation"}
                      </span>
                    ) : order.status === "pending" ? (
                      <button className="secondary-button" disabled={busy === idOf(order)} onClick={() => updateStatus(order, "shipped")}>
                        {busy === idOf(order) ? "Updating…" : "Mark shipped"}
                      </button>
                    ) : order.status === "shipped" ? (
                      <button className="secondary-button" disabled={busy === idOf(order)} onClick={() => updateStatus(order, "delivered")}>
                        {busy === idOf(order) ? "Updating…" : "Mark delivered"}
                      </button>
                    ) : <span className="commerce-empty">Complete</span>}
                  </td>
                )}
                {user?.role === "buyer" && (
                  <td>
                    {!["paid", "pending"].includes(order.paymentStatus) &&
                      !["cancelled", "delivered"].includes(order.status) ? (
                        <button
                          className="secondary-button"
                          type="button"
                          onClick={() => setPaymentOrder(order)}
                        >
                          {order.paymentStatus === "failed" ? "Try M-Pesa again" : "Pay with M-Pesa"}
                        </button>
                      ) : <span className="commerce-empty">{order.paymentStatus === "pending" ? "Awaiting payment" : "—"}</span>}
                  </td>
                )}
              </tr>
              );
            })}</tbody>
          </table>
        </div>
      ) : (
        <EmptyState
          icon={<ShoppingBag size={30} />}
          title={statusFilter === "all" ? "No orders yet" : `No ${statusFilter} orders`}
          description={user?.role === "seller"
            ? "Customer purchases for your products will appear here."
            : "Your purchases will appear here once you place an order."}
        />
      )}
      {paymentOrder && (
        <OrderPaymentModal
          order={paymentOrder}
          onClose={() => setPaymentOrder(null)}
          onInitiated={() => {
            void loadOrders();
            notify("M-Pesa payment prompt sent. Your order will update after provider verification.");
          }}
        />
      )}
    </section>
  );
}

/* =========================================================
   NOTIFICATIONS
   ========================================================= */

function NotificationsView({
  notify,
}) {
  const [items, setItems] =
    useState([]);

  const [loading, setLoading] =
    useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const data =
          await api(
            "/notifications?limit=30"
          );

        setItems(
          extractArray(data)
        );
      } catch {
        notify(
          "Notifications service offline"
        );
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [notify]);

  const markRead = async () => {
    setItems((list) =>
      list.map((item) => ({
        ...item,
        read: true,
        isRead: true,
      }))
    );

    try {
      await api(
        "/notifications/read-all",
        { method: "PATCH" }
      );
    } catch {
      // Optimistic state
    }
  };

  return (
    <section className="content-view">
      <PageHeading
        eyebrow="STORE ACTIVITY"
        title="Notifications"
        description="Stay updated with order requests, buyer messages, and system alerts."
        action={
          <button
            className="secondary-button"
            onClick={markRead}
          >
            Mark all read
          </button>
        }
      />

      {loading ? (
        <div className="loading-box">
          Loading notifications...
        </div>
      ) : items.length ? (
        <div className="notification-list">
          {items.map(
            (item, index) => (
              <div
                className={`notification-row ${
                  item.read ||
                  item.isRead
                    ? ""
                    : "unread-row"
                }`}
                key={
                  idOf(item) ||
                  index
                }
              >
                <div className="notification-icon">
                  <Bell size={17} />
                </div>

                <div>
                  <strong>
                    {item.title ||
                      item.type ||
                      "E-Commerce Alert"}
                  </strong>

                  <p>
                    {item.message ||
                      item.content ||
                      "You have a new update."}
                  </p>

                  <span>
                    {timeAgo(
                      item.createdAt
                    )}
                  </span>
                </div>
              </div>
            )
          )}
        </div>
      ) : (
        <EmptyState
          icon={<Bell size={29} />}
          title="All clear"
          description="No unread order alerts or messages."
        />
      )}
    </section>
  );
}

/* =========================================================
   SETTINGS
   ========================================================= */

function SettingsView({
  user,
  setUser,
  notify,
  logout,
  theme,
  toggleTheme,
}) {
  const isBuyer = user?.role === "buyer";
  const [notifications, setNotifications] =
    useState(
      user?.settings?.notifications !==
        false
    );

  const [publicProfile, setPublicProfile] =
    useState(
      user?.settings?.publicProfile !==
        false
    );
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [passwordSaving, setPasswordSaving] = useState(false);

  const saveSettings =
    async () => {
      try {
        const data =
          await api(
            "/users/me/settings",
            {
              method: "PATCH",
              body: JSON.stringify({
                notifications,
                publicProfile,
              }),
            }
          );

        const updated =
          normalizeUser(
            data?.data ||
              data?.user
          );

        if (updated) {
          setUser(updated);
        }

        notify(
          "Settings saved"
        );
      } catch {
        notify(
          "Settings could not be saved"
        );
      }
    };

  const changePassword = async (event) => {
    event.preventDefault();
    setPasswordError("");
    if (newPassword.length < 8 || newPassword.length > 128) {
      setPasswordError("Your new password must be between 8 and 128 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("The new password and confirmation do not match.");
      return;
    }

    setPasswordSaving(true);
    try {
      const data = await api("/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      notify(data.message || "Password updated. Sign in again.");
      await logout();
    } catch (error) {
      setPasswordError(error.message || "Unable to update your password.");
    } finally {
      setPasswordSaving(false);
    }
  };

  return (
    <section className="content-view">
      <PageHeading
        eyebrow="PREFERENCES"
        title="Settings"
        description={isBuyer
          ? "Manage your appearance and account security."
          : "Manage your account preferences and store security."}
      />

      <div className="settings-card">
        <SettingRow
          title="Dark appearance"
          description="Use the immersive dark theme across your marketplace."
          checked={theme === "dark"}
          onChange={toggleTheme}
        />

        {isBuyer ? (
          <p className="buyer-settings-unavailable">
            Notification and profile-visibility preferences are not available for Buyer accounts yet.
          </p>
        ) : (
          <>
            <SettingRow
              title="Notifications"
              description="Receive alerts for buyer inquiries and order updates."
              checked={notifications}
              onChange={setNotifications}
            />

            <SettingRow
              title="Public Storefront"
              description="Allow buyers and sellers to discover your listings."
              checked={publicProfile}
              onChange={setPublicProfile}
            />

            <button
              className="primary-button full"
              onClick={saveSettings}
            >
              <Save size={16} />
              Save settings
            </button>
          </>
        )}
      </div>

      <form className="commerce-panel password-settings" onSubmit={changePassword}>
        <div className="commerce-panel-heading">
          <div>
            <h2>Account security</h2>
            <p>Change your password. You will need to sign in again on this device.</p>
          </div>
          <KeyRound size={20} />
        </div>
        <label>
          Current password
          <input className="form-input" type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required />
        </label>
        <label>
          New password
          <input className="form-input" type="password" autoComplete="new-password" minLength="8" maxLength="128" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required />
        </label>
        <label>
          Confirm new password
          <input className="form-input" type="password" autoComplete="new-password" minLength="8" maxLength="128" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required />
        </label>
        {passwordError && <p className="form-error" role="alert">{passwordError}</p>}
        <button className="primary-button" type="submit" disabled={passwordSaving}>
          <KeyRound size={16} /> {passwordSaving ? "Updating password…" : "Update password"}
        </button>
      </form>

      <div className="danger-zone">
        <h3>Session Control</h3>
        <p>
          Revoke current session and return to login screen.
        </p>

        <button
          className="danger-button"
          onClick={logout}
        >
          <LogOut size={16} />
          Log out
        </button>
      </div>
    </section>
  );
}

function SettingRow({
  title,
  description,
  checked,
  onChange,
}) {
  return (
    <div className="setting-row">
      <div>
        <strong>
          {title}
        </strong>
        <span>
          {description}
        </span>
      </div>

      <button
        className={`switch ${
          checked ? "checked" : ""
        }`}
        onClick={() =>
          onChange(!checked)
        }
        type="button"
        aria-label={title}
        aria-pressed={checked}
      >
        <span />
      </button>
    </div>
  );
}

/* =========================================================
   SHARED HELPERS & COMPONENTS
   ========================================================= */

function PageHeading({
  eyebrow,
  title,
  description,
  action,
}) {
  return (
    <div className="page-heading">
      <div>
        {eyebrow && (
          <span className="eyebrow">
            {eyebrow}
          </span>
        )}

        <h1>{title}</h1>

        {description && (
          <p>{description}</p>
        )}
      </div>

      {action}
    </div>
  );
}

function EmptyState({
  icon,
  title,
  description,
  action,
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon">
        {icon}
      </div>

      <h2>{title}</h2>
      <p>{description}</p>

      {action && (
        <div className="empty-action">
          {action}
        </div>
      )}
    </div>
  );
}

function PostSkeletons() {
  return (
    <div className="feed">
      {[1, 2, 3].map(
        (item) => (
          <div
            className="post skeleton"
            key={item}
          >
            <div className="skeleton-head">
              <div className="skeleton-circle" />
              <div>
                <div className="skeleton-line wide" />
                <div className="skeleton-line small" />
              </div>
            </div>

            <div className="skeleton-line" />
            <div className="skeleton-line medium" />
            <div className="skeleton-media" />
          </div>
        )
      )}
    </div>
  );
}

/* =========================================================
   STYLES (Dark/Light Responsive Futuristic CSS)
   ========================================================= */

const styles = `
* {
  box-sizing: border-box;
}

html,
body,
#root {
  margin: 0;
  min-height: 100%;
  width: 100%;
}

body {
  font-family:
    Inter,
    system-ui,
    -apple-system,
    BlinkMacSystemFont,
    "Segoe UI",
    sans-serif;
  -webkit-font-smoothing: antialiased;
}

button,
input,
textarea,
select {
  font: inherit;
}

button {
  border: 0;
  cursor: pointer;
}

button:disabled {
  cursor: not-allowed;
  opacity: .55;
}

input,
textarea {
  outline: none;
}

img {
  max-width: 100%;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0,0,0,0);
  white-space: nowrap;
  border: 0;
}

/* DARK & LIGHT THEME VARIABLES */

.theme-dark {
  --bg-main: #211629;
  --bg-topbar: rgba(91, 52, 127, 0.94);
  --bg-panel: #30213b;
  --bg-card: #30213b;
  --bg-input: #291d33;
  --bg-hover: rgba(91, 52, 127, 0.13);
  --border-color: rgba(91, 52, 127, 0.18);
  --border-hover: rgba(91, 52, 127, 0.48);
  --text-main: #fff7fc;
  --text-muted: #d3c4e0;
  --text-dim: #b4a1c5;
  --accent: var(--market-purple-soft);
  --accent-secondary: var(--market-purple-soft);
  --accent-glow: 0 0 25px rgba(91, 52, 127, 0.24);
  --danger: var(--market-purple-soft);
  --green: var(--market-purple-soft);
  --radius-card: var(--market-radius-card);
  --radius-control: var(--market-radius-control);
  --radius-pill: var(--market-radius-pill);
  --motion-fast: var(--market-motion-fast);
  --motion-standard: var(--market-motion-standard);
}

.theme-light {
  --bg-main: var(--market-bg);
  --bg-topbar: rgba(255, 255, 255, 0.9);
  --bg-panel: var(--market-surface);
  --bg-card: var(--market-surface);
  --bg-input: #fffafd;
  --bg-hover: rgba(91, 52, 127, 0.16);
  --border-color: var(--market-border);
  --border-hover: rgba(91, 52, 127, 0.4);
  --text-main: var(--market-purple-deep);
  --text-muted: var(--market-muted);
  --text-dim: rgba(91, 52, 127, 0.58);
  --accent: var(--market-purple);
  --accent-secondary: var(--market-purple);
  --accent-glow: var(--market-shadow);
  --danger: var(--market-purple);
  --green: var(--market-purple);
  --radius-card: var(--market-radius-card);
  --radius-control: var(--market-radius-control);
  --radius-pill: var(--market-radius-pill);
  --motion-fast: var(--market-motion-fast);
  --motion-standard: var(--market-motion-standard);
}

.app-shell {
  display: grid;
  grid-template-columns: 258px minmax(0, 1fr);
  grid-template-rows: 64px minmax(calc(100vh - 64px), 1fr);
  min-height: 100vh;
  width: 100%;
  background-color: var(--bg-main);
  background-image:
    radial-gradient(ellipse at 78% 10%, rgba(91, 52, 127, 0.11), transparent 36%),
    radial-gradient(ellipse at 50% 82%, rgba(91, 52, 127, 0.06), transparent 38%);
  color: var(--text-main);
  transition: background var(--market-motion-standard), color var(--market-motion-standard);
}

.desktop-sidebar {
  position: sticky;
  top: 0;
  z-index: 120;
  grid-column: 1;
  grid-row: 1 / span 2;
  height: 100vh;
  min-height: 560px;
  padding: 24px 16px 16px;
  display: flex;
  flex-direction: column;
  background:
    radial-gradient(ellipse at 10% 0%, rgba(91, 52, 127, 0.16), transparent 48%),
    linear-gradient(180deg, var(--bg-topbar), var(--bg-panel));
  border-right: 1px solid var(--border-color);
}

.sidebar-brand {
  min-height: 48px;
  margin: 0 4px 34px;
  padding: 0;
  display: flex;
  align-items: center;
  gap: 11px;
  background: transparent;
  color: var(--text-main);
  text-align: left;
}

.sidebar-brand > span:last-child {
  display: grid;
  gap: 2px;
}

.sidebar-brand strong {
  font-size: 13px;
  line-height: 1;
  letter-spacing: .12em;
}

.sidebar-brand small {
  color: var(--text-muted);
  font-size: 8px;
  font-weight: 800;
  letter-spacing: .12em;
}

.sidebar-section-label {
  margin: 0 10px 10px;
  color: var(--text-dim);
  font-size: 9px;
  font-weight: 900;
  letter-spacing: .14em;
}

.sidebar-navigation {
  display: grid;
  gap: 5px;
}

.sidebar-navigation .nav-item,
.sidebar-bottom > .nav-item {
  width: 100%;
  min-height: 44px;
  padding: 0 12px;
  display: flex;
  flex-direction: row;
  justify-content: flex-start;
  gap: 12px;
  border-radius: var(--market-radius-control);
  color: var(--text-muted);
  font-size: 12px;
  text-align: left;
  transition: color .18s ease, background .18s ease, transform .18s ease;
}

.sidebar-navigation .nav-item span,
.sidebar-bottom > .nav-item span {
  font-size: 12px;
  font-weight: 700;
}

.sidebar-navigation .nav-item:hover,
.sidebar-bottom > .nav-item:hover {
  background: var(--bg-hover);
  color: var(--text-main);
  transform: translateX(2px);
}

.sidebar-navigation .nav-item.active,
.sidebar-bottom > .nav-item.active {
  background: linear-gradient(100deg, rgba(91, 52, 127, .2), rgba(91, 52, 127, .08));
  color: var(--accent-secondary);
  box-shadow: inset 2px 0 var(--accent-secondary);
}

.sidebar-create-button {
  min-height: 44px;
  margin: 22px 4px;
  padding: 0 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 9px;
  border-radius: 12px;
  background: linear-gradient(110deg, var(--market-purple-deep), var(--market-purple) 58%, var(--market-purple));
  color: #fff;
  font-size: 11px;
  font-weight: 800;
  box-shadow: 0 8px 24px rgba(91, 52, 127, .28);
  transition: transform .18s ease, box-shadow .18s ease;
}

.sidebar-create-button:hover {
  transform: translateY(-2px);
  box-shadow: 0 12px 28px rgba(91, 52, 127, .36);
}

.sidebar-bottom {
  margin-top: auto;
  display: grid;
  gap: 5px;
}

.sidebar-bottom > .nav-item:hover {
  color: var(--market-purple-soft);
  background: rgba(91, 52, 127, .12);
}

.sidebar-bottom > .nav-item.active {
  color: var(--market-purple-soft);
  background: linear-gradient(100deg, rgba(91, 52, 127, .2), rgba(91, 52, 127, .1));
  box-shadow: inset 2px 0 var(--market-purple-soft);
}

.sidebar-user {
  min-width: 0;
  margin-top: 14px;
  padding: 10px;
  display: flex;
  align-items: center;
  gap: 9px;
  border: 1px solid rgba(91, 52, 127, .42);
  border-radius: 14px;
  background:
    linear-gradient(120deg, rgba(91, 52, 127, .24), rgba(91, 52, 127, .12) 65%, rgba(91, 52, 127, .06)),
    var(--bg-card);
  box-shadow: 0 6px 20px rgba(91, 52, 127, .12);
  transition: border-color .18s ease, box-shadow .18s ease;
}

.sidebar-user:hover {
  border-color: rgba(91, 52, 127, .48);
  box-shadow: 0 8px 24px rgba(91, 52, 127, .14);
}

.sidebar-user-details {
  min-width: 0;
  flex: 1;
}

.sidebar-user-details strong,
.sidebar-user-details span {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sidebar-user-details strong {
  color: var(--text-main);
  font-size: 10px;
  font-weight: 800;
}

.sidebar-user-details span {
  margin-top: 3px;
  color: var(--text-muted);
  font-size: 8px;
  text-transform: capitalize;
}

.sidebar-logout {
  width: 34px;
  height: 34px;
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  border-radius: 10px;
  background: transparent;
  color: var(--text-muted);
}

.sidebar-logout:hover {
  background: rgba(91, 52, 127, .12);
  color: var(--danger);
}

.topbar {
  position: fixed;
  top: 0;
  left: 258px;
  z-index: 100;
  grid-column: 2;
  grid-row: 1;
  width: calc(100% - 258px);
  height: 64px;
  padding: 0 22px;
  display: flex;
  align-items: center;
  gap: 20px;
  background: var(--bg-topbar);
  border-bottom: 1px solid var(--border-color);
  backdrop-filter: blur(12px);
}

.topbar > .brand {
  display: none;
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  background: transparent;
  color: var(--text-main);
  font-weight: 900;
  font-size: 16px;
}

.brand-mark {
  width: 34px;
  height: 34px;
  border-radius: 11px;
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, var(--market-purple-deep), var(--market-purple));
  color: white;
  box-shadow: 0 0 15px rgba(91, 52, 127, 0.4);
}

.desktop-search,
.community-search,
.search-field-large,
.panel-search {
  display: flex;
  align-items: center;
  gap: 8px;
}

.desktop-search {
  width: min(450px, 50vw);
  height: 40px;
  padding: 0 14px;
  border-radius: 12px;
  background: var(--bg-input);
  border: 1px solid var(--border-color);
  color: var(--text-muted);
}

.desktop-search input,
.community-search input,
.search-field-large input,
.panel-search input {
  min-width: 0;
  flex: 1;
  border: 0;
  background: transparent;
  color: var(--text-main);
}

.desktop-search input {
  font-size: 11px;
  font-weight: 600;
}

.top-actions {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
}

.seller-portal-top-link {
  min-height: 40px;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 0 12px;
  border: 1px solid var(--market-border);
  border-radius: 11px;
  color: var(--market-purple);
  background: var(--market-bg);
  font-size: 11px;
  font-weight: 800;
  white-space: nowrap;
}

.top-icon,
.profile-trigger {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  display: grid;
  place-items: center;
  color: var(--text-main);
  transition: all 0.2s ease;
}

.top-icon:hover {
  border-color: var(--accent);
  background: var(--bg-hover);
}

.mobile-search-button {
  display: none;
}

.mobile-menu-button {
  display: none;
}

.mobile-menu-backdrop {
  position: fixed;
  z-index: 180;
  inset: 64px 0 0;
  background: rgba(91, 52, 127, 0.45);
}

.mobile-menu {
  position: absolute;
  top: 0;
  right: max(12px, calc((100vw - 950px) / 2));
  width: min(280px, calc(100vw - 24px));
  padding: 8px;
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: 0 0 16px 16px;
  box-shadow: 0 18px 36px rgba(0, 0, 0, .28);
}

.mobile-menu .nav-item {
  width: 100%;
  min-height: 44px;
  flex-direction: row;
  justify-content: flex-start;
  gap: 12px;
  padding: 0 12px;
  border-radius: 10px;
  color: var(--text-main);
  font-size: 12px;
  text-align: left;
}

.mobile-menu .nav-item:hover,
.mobile-menu .nav-item.active {
  background: var(--bg-hover);
  color: var(--accent);
}

.mobile-menu .nav-item span {
  font-size: 12px;
}

.profile-dropdown {
  position: fixed;
  z-index: 200;
  right: 18px;
  top: 68px;
  width: 255px;
  padding: 8px;
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: 16px;
  box-shadow: 0 20px 40px rgba(0,0,0,.4);
}

.dropdown-user {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px;
  border-bottom: 1px solid var(--border-color);
  margin-bottom: 6px;
}

.dropdown-user strong,
.dropdown-user span {
  display: block;
}

.dropdown-user strong {
  font-size: 12px;
  font-weight: 800;
  color: var(--text-main);
}

.dropdown-user span {
  margin-top: 2px;
  color: var(--text-muted);
  font-size: 9px;
}

.profile-dropdown > button {
  width: 100%;
  height: 40px;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 10px;
  background: transparent;
  border-radius: 10px;
  text-align: left;
  color: var(--text-main);
  font-size: 11px;
  font-weight: 700;
  transition: background 0.15s ease;
}

.profile-dropdown > button:hover {
  background: var(--bg-hover);
}

.profile-dropdown .danger {
  color: var(--danger);
}

/* AVATAR */

.avatar {
  object-fit: cover;
  border-radius: 12px;
  display: block;
  flex-shrink: 0;
}

.avatar-letter {
  display: grid;
  place-items: center;
  border-radius: 12px;
  background: rgba(91, 52, 127, 0.15);
  color: var(--accent);
  font-weight: 900;
  border: 1px solid var(--border-color);
}

/* PAGE CONTAINER */

.page {
  grid-column: 2;
  grid-row: 2;
  width: 100%;
  max-width: 950px;
  min-height: calc(100vh - 64px);
  margin: 0 auto;
  padding: 28px 20px 100px;
}

.page-heading {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
  margin-bottom: 24px;
}

.eyebrow {
  display: block;
  margin-bottom: 6px;
  color: var(--accent);
  font-size: 10px;
  letter-spacing: .14em;
  font-weight: 900;
}

.page-heading h1,
.community-mobile-header h1,
.inbox-heading h1 {
  margin: 0;
  font-size: 28px;
  font-weight: 900;
  letter-spacing: -.02em;
  color: var(--text-main);
}

.page-heading p,
.inbox-heading p {
  max-width: 580px;
  margin: 6px 0 0;
  color: var(--text-muted);
  font-size: 12px;
  line-height: 1.6;
}

/* COMMUNITY & FEED */

.community-page {
  width: min(100%, 680px);
  margin: 0 auto;
}

.community-mobile-header {
  display: none;
}

.composer {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 4px 0 16px;
}

.mind-input {
  flex: 1;
  min-width: 0;
  height: 42px;
  padding: 0 16px;
  border: 1px solid var(--border-color);
  border-radius: 12px;
  background: var(--bg-card);
  color: var(--text-muted);
  text-align: left;
  font-size: 11px;
  font-weight: 600;
  transition: border-color 0.2s ease;
}

.mind-input:hover {
  border-color: var(--accent);
}

.gallery-button {
  width: 42px;
  height: 42px;
  border-radius: 12px;
  display: grid;
  place-items: center;
  flex-shrink: 0;
  background: linear-gradient(135deg, var(--market-purple), var(--market-purple-deep));
  color: white;
  box-shadow: 0 4px 15px rgba(91, 52, 127, 0.3);
}

.community-tools {
  margin-bottom: 16px;
}

.community-search {
  height: 42px;
  padding: 0 14px;
  border: 1px solid var(--border-color);
  border-radius: 12px;
  background: var(--bg-card);
  color: var(--text-muted);
}

.community-search input {
  font-size: 11px;
  font-weight: 600;
}

.category-scroll {
  display: flex;
  gap: 8px;
  overflow-x: auto;
  scrollbar-width: none;
  padding: 10px 0 4px;
}

.category-scroll::-webkit-scrollbar {
  display: none;
}

.category-pill {
  flex: 0 0 auto;
  height: 32px;
  padding: 0 16px;
  border-radius: 999px;
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  color: var(--text-muted);
  font-size: 10px;
  font-weight: 800;
  transition: all 0.2s ease;
}

.category-pill.active {
  background: linear-gradient(135deg, var(--market-purple), var(--market-purple-deep));
  color: white;
  border-color: transparent;
  box-shadow: 0 4px 15px rgba(91, 52, 127, 0.35);
}

.feed {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.post {
  position: relative;
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: var(--market-radius-card);
  box-shadow: var(--accent-glow);
  overflow: visible;
  transition: border-color 0.2s ease;
}

.post:hover {
  border-color: var(--border-hover);
}

.post-head {
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px 18px 10px;
}

.post-author {
  flex: 1;
  min-width: 0;
}

.post-author strong {
  display: block;
  font-size: 12px;
  font-weight: 800;
  color: var(--text-main);
}

.post-author span {
  display: block;
  margin-top: 3px;
  color: var(--text-muted);
  font-size: 9px;
}

.more {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background: transparent;
  color: var(--text-muted);
  display: grid;
  place-items: center;
}

.more:hover {
  background: var(--bg-hover);
}

.post-menu {
  position: absolute;
  z-index: 30;
  top: 52px;
  right: 16px;
  width: 190px;
  padding: 6px;
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: 14px;
  box-shadow: 0 15px 35px rgba(0,0,0,.4);
}

.post-menu button {
  width: 100%;
  min-height: 38px;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 8px;
  background: transparent;
  color: var(--text-main);
  text-align: left;
  font-size: 11px;
  font-weight: 700;
}

.post-menu button:hover {
  background: var(--bg-hover);
}

.post-menu .danger {
  color: var(--danger);
}

.post-body {
  padding: 0 18px 12px;
}

.post-body h3 {
  margin: 0 0 6px;
  font-size: 15px;
  font-weight: 800;
  color: var(--text-main);
}

.post-body p {
  margin: 0;
  white-space: pre-wrap;
  word-break: break-word;
  color: var(--text-main);
  font-size: 12px;
  line-height: 1.6;
}

.see-more {
  padding: 0;
  background: transparent;
  color: var(--accent);
  font-size: inherit;
  font-weight: 800;
}

.post-image {
  width: calc(100% - 36px);
  margin: 0 18px 12px;
  border-radius: 14px;
  overflow: hidden;
  background: var(--bg-input);
  border: 1px solid var(--border-color);
}

.post-image img {
  width: 100%;
  max-height: 520px;
  object-fit: cover;
  display: block;
}

.post-attachment {
  margin: 0 18px 12px;
  min-height: 40px;
  padding: 0 14px;
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--accent);
  background: rgba(91, 52, 127, 0.1);
  border: 1px solid var(--border-color);
  border-radius: 10px;
  text-decoration: none;
  font-size: 11px;
  font-weight: 800;
}

.tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 0 18px 8px;
}

.tags span {
  color: var(--accent);
  font-size: 10px;
  font-weight: 700;
}

.engagement-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 32px;
  padding: 6px 18px;
  color: var(--text-muted);
  font-size: 10px;
}

.engagement-like {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--danger);
  font-weight: 800;
}

.post-actions {
  margin: 0 18px;
  min-height: 44px;
  display: grid;
  grid-template-columns: repeat(3,1fr);
  border-top: 1px solid var(--border-color);
}

.post-actions button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  background: transparent;
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 800;
  transition: all 0.15s ease;
}

.post-actions button:hover {
  background: var(--bg-hover);
  color: var(--text-main);
}

.post-actions button.liked,
.post-actions button.active {
  color: var(--accent);
}

.comments {
  margin: 0 18px;
  padding: 12px 0;
  border-top: 1px solid var(--border-color);
}

.comment {
  display: flex;
  gap: 8px;
  margin-bottom: 10px;
}

.comment-bubble {
  padding: 8px 12px;
  border-radius: 12px;
  background: var(--bg-input);
  border: 1px solid var(--border-color);
  max-width: min(85%, 470px);
}

.comment-bubble strong {
  font-size: 10px;
  color: var(--text-main);
}

.comment-bubble p {
  margin: 3px 0;
  font-size: 11px;
  line-height: 1.5;
  color: var(--text-main);
}

.comment-bubble span {
  color: var(--text-dim);
  font-size: 8px;
}

.comment-compose {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
}

.comment-compose input,
.message-compose input {
  flex: 1;
  min-width: 0;
  height: 38px;
  padding: 0 14px;
  border: 1px solid var(--border-color);
  border-radius: 999px;
  font-size: 11px;
  background: var(--bg-input);
  color: var(--text-main);
}

.comment-compose input:focus,
.message-compose input:focus {
  border-color: var(--accent);
}

.comment-compose button,
.message-compose button {
  width: 38px;
  height: 38px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: linear-gradient(135deg, var(--market-purple), var(--market-purple-deep));
  color: white;
}

.no-comments {
  padding: 12px;
  text-align: center;
  color: var(--text-dim);
  font-size: 10px;
}

.feed-end {
  min-height: 50px;
  display: grid;
  place-items: center;
  color: var(--text-dim);
  font-size: 10px;
  font-weight: 700;
}

/* BUTTONS */

.primary-button,
.secondary-button,
.danger-button {
  min-height: 42px;
  padding: 0 18px;
  border-radius: 12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  font-size: 11px;
  font-weight: 800;
  transition: all 0.2s ease;
}

.primary-button {
  background: linear-gradient(135deg, var(--market-purple), var(--market-purple-deep));
  color: white;
  box-shadow: 0 4px 15px rgba(91, 52, 127, 0.35);
}

.primary-button:hover {
  transform: translateY(-1px);
}

.secondary-button {
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  color: var(--text-main);
}

.secondary-button:hover {
  border-color: var(--accent);
}

.danger-button {
  background: rgba(91, 52, 127, 0.15);
  border: 1px solid rgba(91, 52, 127, 0.3);
  color: var(--danger);
}

.primary-button.full,
.secondary-button.full {
  width: 100%;
}

/* PROFILE PAGE */

.profile-cover {
  height: 150px;
  border-radius: 20px 20px 0 0;
  background: linear-gradient(135deg, var(--market-purple-deep), var(--market-purple), var(--market-purple-deep));
}

.profile-card {
  position: relative;
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-top: 0;
  border-radius: 0 0 20px 20px;
  padding: 0 28px 28px;
  box-shadow: var(--accent-glow);
}

.profile-avatar-wrap {
  position: relative;
  width: 90px;
  height: 90px;
  margin-top: -45px;
}

.profile-avatar-large {
  width: 90px;
  height: 90px;
  border-radius: 18px;
  object-fit: cover;
  border: 4px solid var(--bg-card);
  display: grid;
  place-items: center;
}

.profile-avatar-letter {
  background: rgba(91, 52, 127, 0.2);
  color: var(--accent);
  font-size: 36px;
  font-weight: 900;
}

.avatar-edit {
  position: absolute;
  right: -6px;
  bottom: -6px;
  width: 32px;
  height: 32px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  background: var(--accent);
  color: white;
  border: 2px solid var(--bg-card);
}

.profile-heading-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  margin-top: 12px;
}

.profile-heading-row h1 {
  margin: 0;
  font-size: 24px;
  font-weight: 900;
  color: var(--text-main);
}

.profile-heading-row span {
  display: block;
  margin-top: 4px;
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 600;
}

.profile-info {
  margin-top: 18px;
}

.profile-info p {
  margin: 0 0 8px;
  color: var(--text-main);
  font-size: 12px;
  line-height: 1.6;
}

.profile-info span {
  color: var(--text-dim);
  font-size: 10px;
}

.profile-form {
  margin-top: 18px;
  display: grid;
  gap: 14px;
}

.profile-form label {
  display: grid;
  gap: 6px;
  color: var(--text-muted);
  font-size: 10px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: .05em;
}

.form-input {
  width: 100%;
  min-height: 42px;
  padding: 0 14px;
  border: 1px solid var(--border-color);
  border-radius: 12px;
  background: var(--bg-input);
  color: var(--text-main);
  font-size: 11px;
  font-weight: 600;
}

.form-input:focus {
  border-color: var(--accent);
}

.textarea {
  min-height: 95px;
  padding-top: 12px;
  resize: vertical;
}

.profile-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

.profile-stats {
  margin-top: 24px;
  padding-top: 20px;
  border-top: 1px solid var(--border-color);
  display: grid;
  grid-template-columns: repeat(3,1fr);
  text-align: center;
}

.profile-stats strong,
.profile-stats span {
  display: block;
}

.profile-stats strong {
  font-size: 20px;
  font-weight: 900;
  color: var(--text-main);
}

.profile-stats span {
  margin-top: 3px;
  color: var(--text-muted);
  font-size: 9px;
  font-weight: 700;
  text-transform: uppercase;
}

/* INBOX & MESSAGING */

.inbox-heading {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 20px;
  margin-bottom: 24px;
}

.inbox-layout {
  display: grid;
  grid-template-columns: 320px 1fr;
  min-height: 600px;
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: 18px;
  overflow: hidden;
  box-shadow: var(--accent-glow);
}

.conversation-panel {
  border-right: 1px solid var(--border-color);
  overflow-y: auto;
}

.panel-title {
  min-height: 52px;
  padding: 0 16px;
  display: flex;
  align-items: center;
  gap: 10px;
  border-bottom: 1px solid var(--border-color);
  font-size: 11px;
  font-weight: 800;
  color: var(--text-main);
}

.panel-search {
  margin: 12px;
  height: 38px;
  padding: 0 12px;
  border: 1px solid var(--border-color);
  border-radius: 12px;
  background: var(--bg-input);
  color: var(--text-muted);
}

.panel-search input {
  font-size: 10px;
}

.conversation,
.person-row {
  position: relative;
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
  border-bottom: 1px solid var(--border-color);
  background: transparent;
  text-align: left;
  transition: background 0.15s ease;
}

.conversation:hover,
.conversation.active,
.person-row:hover {
  background: var(--bg-hover);
}

.conversation > div,
.person-row > div {
  min-width: 0;
  flex: 1;
}

.conversation strong,
.person-row strong {
  display: block;
  font-size: 11px;
  font-weight: 800;
  color: var(--text-main);
}

.conversation p {
  margin: 3px 0;
  color: var(--text-muted);
  font-size: 10px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.conversation span,
.person-row span {
  color: var(--text-dim);
  font-size: 8px;
}

.unread {
  width: 20px;
  height: 20px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: var(--accent);
  color: white;
  font-size: 8px;
  font-weight: 900;
}

.chat-panel {
  min-width: 0;
  display: flex;
  flex-direction: column;
  background: var(--bg-main);
}

.chat-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 30px;
  text-align: center;
  color: var(--text-muted);
}

.chat-empty h3 {
  margin: 6px 0 0;
  color: var(--text-main);
  font-size: 16px;
  font-weight: 800;
}

.chat-empty p {
  max-width: 280px;
  margin: 0 0 10px;
  font-size: 11px;
  line-height: 1.6;
}

.chat-header {
  min-height: 65px;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 16px;
  background: var(--bg-card);
  border-bottom: 1px solid var(--border-color);
}

.chat-header > div:last-child {
  min-width: 0;
}

.chat-header strong,
.chat-header span {
  display: block;
}

.chat-header strong {
  font-size: 12px;
  font-weight: 800;
  color: var(--text-main);
}

.chat-header span {
  margin-top: 2px;
  color: var(--text-muted);
  font-size: 9px;
}

.chat-back {
  display: none;
  width: 34px;
  height: 34px;
  place-items: center;
  background: transparent;
  border-radius: 10px;
  color: var(--text-main);
}

.messages {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.message-row {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  max-width: 82%;
}

.message-row.mine {
  align-self: flex-end;
}

.message-bubble {
  padding: 10px 14px;
  border-radius: 14px 14px 14px 4px;
  background: var(--bg-card);
  border: 1px solid var(--border-color);
}

.message-row.mine .message-bubble {
  border-radius: 14px 14px 4px 14px;
  background: linear-gradient(135deg, var(--market-purple), var(--market-purple-deep));
  color: white;
  border: 0;
}

.message-bubble p {
  margin: 0;
  font-size: 11px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
}

.message-bubble span {
  display: block;
  margin-top: 4px;
  opacity: .75;
  font-size: 8px;
}

.message-compose {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px;
  background: var(--bg-card);
  border-top: 1px solid var(--border-color);
}

.empty-conversations {
  min-height: 300px;
  padding: 30px 18px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  text-align: center;
  color: var(--text-muted);
}

.empty-conversations strong {
  color: var(--text-main);
  font-size: 13px;
  font-weight: 800;
}

.empty-conversations span {
  max-width: 220px;
  font-size: 10px;
  line-height: 1.5;
}

/* SEARCH & CATALOG */

.search-field-large {
  height: 48px;
  margin-bottom: 22px;
  padding: 0 16px;
  border: 1px solid var(--border-color);
  border-radius: 14px;
  background: var(--bg-card);
  color: var(--text-muted);
}

.search-field-large input {
  font-size: 11px;
  font-weight: 600;
}

.search-results {
  display: grid;
  gap: 20px;
}

.search-section {
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: 16px;
  overflow: hidden;
}

.search-section h2 {
  margin: 0;
  padding: 14px 16px;
  border-bottom: 1px solid var(--border-color);
  font-size: 13px;
  font-weight: 800;
  color: var(--text-main);
}

.search-person,
.search-result {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--border-color);
}

.search-person:last-child,
.search-result:last-child {
  border-bottom: 0;
}

.search-person > div,
.search-result {
  min-width: 0;
}

.search-person strong,
.search-person span,
.search-result strong,
.search-result span {
  display: block;
}

.search-person strong,
.search-result strong {
  font-size: 11px;
  font-weight: 800;
  color: var(--text-main);
}

.search-person span,
.search-result span {
  margin-top: 3px;
  color: var(--text-muted);
  font-size: 9px;
}

.small-empty {
  padding: 18px;
  color: var(--text-dim);
  font-size: 10px;
}

/* HOME COMMAND CENTER */

.hero-card {
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 26px;
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: 20px;
  margin-bottom: 16px;
  box-shadow: var(--accent-glow);
}

.hero-card h2 {
  margin: 0;
  font-size: 22px;
  font-weight: 900;
  color: var(--text-main);
}

.hero-card p {
  max-width: 520px;
  margin: 6px 0 0;
  color: var(--text-muted);
  font-size: 12px;
  line-height: 1.6;
}

.quick-grid {
  display: grid;
  grid-template-columns: repeat(4,1fr);
  gap: 14px;
}

.quick-grid button {
  min-height: 130px;
  padding: 18px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  gap: 8px;
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: 18px;
  text-align: left;
  color: var(--accent);
  box-shadow: var(--accent-glow);
  transition: transform 0.2s ease, border-color 0.2s ease;
}

.quick-grid button:hover {
  transform: translateY(-2px);
  border-color: var(--border-hover);
}

.quick-grid strong {
  color: var(--text-main);
  font-size: 12px;
  font-weight: 800;
}

.quick-grid span {
  color: var(--text-muted);
  font-size: 9px;
}

/* PRODUCTS GRID */

.product-grid {
  display: grid;
  grid-template-columns: repeat(3,1fr);
  gap: 14px;
}

.product-card {
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: 18px;
  overflow: hidden;
  box-shadow: var(--accent-glow);
}

.product-image {
  aspect-ratio: 1.15;
  display: grid;
  place-items: center;
  background: var(--bg-input);
  color: var(--text-dim);
  overflow: hidden;
}

.product-image img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.product-info {
  padding: 14px;
}

.product-info > span {
  color: var(--accent);
  font-size: 9px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: .05em;
}

.product-info h3 {
  margin: 5px 0;
  font-size: 13px;
  font-weight: 800;
  color: var(--text-main);
}

.product-info p {
  height: 36px;
  overflow: hidden;
  margin: 0 0 10px;
  color: var(--text-muted);
  font-size: 10px;
  line-height: 1.5;
}

.product-info > strong {
  display: block;
  margin-bottom: 12px;
  font-size: 15px;
  font-weight: 900;
  color: var(--text-main);
}

.commerce-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 16px;
}

.commerce-stat,
.commerce-panel {
  background: color-mix(in srgb, var(--bg-card) 88%, transparent);
  border: 1px solid var(--border-color);
  border-radius: 18px;
  box-shadow: var(--accent-glow);
  backdrop-filter: blur(14px);
}

.commerce-stat {
  min-width: 0;
  padding: 16px;
}

.commerce-stat span,
.commerce-stat small {
  display: block;
  color: var(--text-muted);
  font-size: 10px;
}

.commerce-stat strong {
  display: block;
  margin: 8px 0 4px;
  color: var(--text-main);
  font-size: clamp(17px, 2vw, 23px);
  overflow-wrap: anywhere;
}

.commerce-panel {
  padding: 18px;
  margin-bottom: 16px;
}

.commerce-panel-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}

.commerce-panel-heading h2 {
  margin: 0;
  color: var(--text-main);
  font-size: 15px;
}

.commerce-panel-heading p,
.commerce-empty {
  margin: 5px 0 0;
  color: var(--text-muted);
  font-size: 10px;
}

.commerce-table-wrap {
  width: 100%;
  overflow-x: auto;
}

.commerce-table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
}

.commerce-table th,
.commerce-table td {
  padding: 11px 10px;
  border-bottom: 1px solid var(--border-color);
  color: var(--text-main);
  font-size: 10px;
  white-space: nowrap;
}

.commerce-table th {
  color: var(--text-muted);
  font-size: 9px;
  text-transform: uppercase;
  letter-spacing: .06em;
}

.commerce-status {
  display: inline-flex;
  padding: 5px 8px;
  border-radius: 999px;
  background: var(--bg-hover);
  color: var(--accent);
  font-size: 9px;
  font-weight: 800;
  text-transform: capitalize;
}

.commerce-status.pending,
.commerce-stock.low {
  color: var(--market-purple);
}

.commerce-status.shipped {
  color: var(--accent-secondary);
}

.commerce-status.delivered {
  color: var(--green);
}

.commerce-error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 14px;
  margin-bottom: 14px;
  border: 1px solid rgba(91, 52, 127, .35);
  border-radius: 12px;
  background: rgba(91, 52, 127, .08);
  color: var(--text-main);
  font-size: 11px;
}

.revenue-chart {
  height: 190px;
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 12px;
  align-items: end;
}

.revenue-column {
  height: 100%;
  display: grid;
  grid-template-rows: 18px 1fr 18px;
  gap: 6px;
  min-width: 0;
  text-align: center;
}

.revenue-column strong,
.revenue-column span {
  overflow: hidden;
  color: var(--text-muted);
  font-size: 9px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.revenue-bar-track {
  display: flex;
  align-items: end;
  overflow: hidden;
  border-radius: 8px;
  background: var(--bg-input);
}

.revenue-bar {
  width: 100%;
  min-height: 4px;
  border-radius: 8px;
  background: linear-gradient(180deg, var(--accent-secondary), var(--accent));
  transition: height .25s ease;
}

.commerce-filters {
  display: flex;
  gap: 12px;
  margin-bottom: 14px;
}

.commerce-filters label,
.product-form-grid label,
.inventory-edit label {
  display: grid;
  gap: 6px;
  color: var(--text-muted);
  font-size: 10px;
  font-weight: 700;
}

.commerce-filters label {
  min-width: 180px;
}

.product-create-form .primary-button {
  margin-top: 12px;
}

.product-form-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

.product-description-field {
  grid-column: span 3;
}

.commerce-sort {
  min-width: 160px;
  padding: 0 12px;
  border: 1px solid var(--border-color);
  border-radius: 12px;
  background: var(--bg-input);
  color: var(--text-main);
}

.commerce-stock {
  display: block;
  margin: 0 0 10px;
  color: var(--green) !important;
  font-size: 10px !important;
  font-weight: 700;
  text-transform: none !important;
}

.commerce-stock.low {
  color: var(--market-purple) !important;
}

.inventory-edit {
  display: grid;
  gap: 8px;
  margin-bottom: 10px;
}

.buyer-order-controls {
  display: grid;
  gap: 8px;
  margin-bottom: 10px;
}

.buyer-order-controls label {
  display: grid;
  grid-template-columns: 1fr 90px;
  align-items: center;
  gap: 8px;
  color: var(--text-muted);
  font-size: 10px;
}

.inventory-edit .form-input {
  min-height: 36px;
}

/* SETTINGS CARD */

.settings-card,
.danger-zone,
.notification-list {
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: 18px;
  box-shadow: var(--accent-glow);
}

.settings-card {
  padding: 8px 18px 18px;
}

.setting-row {
  min-height: 68px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  border-bottom: 1px solid var(--border-color);
}

.setting-row strong,
.setting-row span {
  display: block;
}

.setting-row strong {
  font-size: 12px;
  font-weight: 800;
  color: var(--text-main);
}

.setting-row span {
  margin-top: 4px;
  color: var(--text-muted);
  font-size: 9px;
}

.switch {
  width: 42px;
  height: 24px;
  padding: 3px;
  border-radius: 12px;
  background: var(--bg-input);
  border: 1px solid var(--border-color);
}

.switch span {
  width: 16px;
  height: 16px;
  margin: 0;
  border-radius: 50%;
  background: var(--text-muted);
  transition: transform .18s ease, background .18s ease;
}

.switch.checked {
  background: var(--accent);
  border-color: var(--accent);
}

.switch.checked span {
  transform: translateX(18px);
  background: white;
}

.danger-zone {
  margin-top: 18px;
  padding: 20px;
}

.danger-zone h3 {
  margin: 0;
  font-size: 14px;
  font-weight: 800;
  color: var(--text-main);
}

.danger-zone p {
  color: var(--text-muted);
  font-size: 10px;
  margin: 4px 0 12px;
}

/* NOTIFICATIONS LIST */

.notification-row {
  display: flex;
  gap: 12px;
  padding: 16px;
  border-bottom: 1px solid var(--border-color);
}

.notification-row:last-child {
  border-bottom: 0;
}

.notification-icon {
  width: 38px;
  height: 38px;
  flex-shrink: 0;
  display: grid;
  place-items: center;
  border-radius: 12px;
  background: rgba(91, 52, 127, 0.15);
  color: var(--accent);
}

.notification-row strong {
  font-size: 11px;
  font-weight: 800;
  color: var(--text-main);
}

.notification-row p {
  margin: 4px 0;
  color: var(--text-muted);
  font-size: 10px;
  line-height: 1.5;
}

.notification-row span {
  color: var(--text-dim);
  font-size: 8px;
}

.unread-row {
  background: var(--bg-hover);
}

/* MODAL DIALOGS */

.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 500;
  padding: 18px;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: rgba(91, 52, 127, 0.75);
  backdrop-filter: blur(8px);
}

.modal {
  width: 100%;
  max-width: 580px;
  max-height: 92vh;
  overflow-y: auto;
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: 22px;
  box-shadow: 0 25px 50px rgba(0, 0, 0, 0.6);
  animation: modal-up .2s ease-out;
}

@keyframes modal-up {
  from { transform: translateY(25px); opacity: 0; }
  to { transform: translateY(0); opacity: 1; }
}

.modal-header {
  min-height: 72px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 18px;
  border-bottom: 1px solid var(--border-color);
}

.modal-header h2 {
  margin: 0;
  font-size: 18px;
  font-weight: 900;
  color: var(--text-main);
}

.modal-header p {
  margin: 4px 0 0;
  color: var(--text-muted);
  font-size: 10px;
}

.modal-close {
  width: 36px;
  height: 36px;
  display: grid;
  place-items: center;
  border-radius: 10px;
  background: var(--bg-input);
  color: var(--text-main);
  border: 1px solid var(--border-color);
}

.modal-form {
  padding: 16px;
  display: grid;
  gap: 12px;
}

.image-picker {
  min-height: 150px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border: 2px dashed var(--border-color);
  border-radius: 14px;
  background: var(--bg-input);
  color: var(--text-muted);
  cursor: pointer;
  overflow: hidden;
}

.image-picker strong {
  color: var(--text-main);
  font-size: 12px;
}

.image-picker span {
  font-size: 10px;
}

.image-picker img {
  width: 100%;
  max-height: 280px;
  object-fit: contain;
}

.form-error {
  margin: 14px 16px 0;
  padding: 12px;
  border-radius: 10px;
  background: rgba(91, 52, 127, 0.15);
  border: 1px solid rgba(91, 52, 127, 0.3);
  color: var(--danger);
  font-size: 10px;
  line-height: 1.5;
  font-weight: 600;
}

.modal-user {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 4px 2px;
}

.modal-user strong,
.modal-user span {
  display: block;
}

.modal-user strong {
  font-size: 11px;
  color: var(--text-main);
  font-weight: 800;
}

.modal-user span {
  margin-top: 2px;
  color: var(--text-muted);
  font-size: 9px;
}

/* EMPTY STATES & LOADING SKELETONS */

.empty-state {
  min-height: 320px;
  padding: 40px 20px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  color: var(--text-muted);
}

.empty-icon {
  width: 60px;
  height: 60px;
  margin-bottom: 14px;
  display: grid;
  place-items: center;
  border-radius: 18px;
  background: rgba(91, 52, 127, 0.15);
  color: var(--accent);
}

.empty-state h2 {
  margin: 0 0 6px;
  color: var(--text-main);
  font-size: 17px;
  font-weight: 800;
}

.empty-state p {
  max-width: 320px;
  margin: 0;
  font-size: 11px;
  line-height: 1.6;
}

.empty-action {
  margin-top: 16px;
}

.loading-box {
  min-height: 120px;
  display: grid;
  place-items: center;
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 700;
}

.skeleton {
  padding: 18px;
  overflow: hidden;
}

.skeleton-head {
  display: flex;
  gap: 12px;
  margin-bottom: 16px;
}

.skeleton-circle,
.skeleton-line,
.skeleton-media {
  background: var(--bg-input);
  animation: skeleton 1.3s infinite ease-in-out;
  border-radius: 8px;
}

.skeleton-circle {
  width: 42px;
  height: 42px;
  border-radius: 12px;
}

.skeleton-line {
  width: 82%;
  height: 12px;
  margin-bottom: 10px;
}

.skeleton-line.wide {
  width: 150px;
}

.skeleton-line.small {
  width: 75px;
}

.skeleton-line.medium {
  width: 52%;
}

.skeleton-media {
  width: 100%;
  height: 260px;
  margin-top: 16px;
}

@keyframes skeleton {
  0%, 100% { opacity: .4; }
  50% { opacity: .8; }
}

/* NAVIGATION & FAB */

.bottom-nav {
  position: fixed;
  z-index: 300;
  left: 50%;
  bottom: 0;
  transform: translateX(-50%);
  width: 100%;
  max-width: 950px;
  height: 64px;
  padding: 6px max(10px, calc((100vw - 950px) / 2));
  display: grid;
  grid-template-columns: repeat(4,1fr);
  background:
    linear-gradient(110deg, rgba(91, 52, 127, .38), rgba(91, 52, 127, .2) 45%, rgba(91, 52, 127, .32)),
    var(--bg-topbar);
  border: 1px solid rgba(91, 52, 127, .48);
  border-bottom: 0;
  border-radius: 20px 20px 0 0;
  backdrop-filter: blur(20px) saturate(1.6);
  box-shadow: 0 -12px 36px rgba(91, 52, 127, .24);
  display: none;
}

.nav-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  background: transparent;
  color: var(--text-muted);
  font-size: 10px;
  font-weight: 700;
}

.nav-item.active {
  color: var(--accent-secondary);
}

.bottom-nav .nav-item {
  min-width: 0;
  border-radius: 13px;
  transition: color .18s ease, background .18s ease, transform .18s ease;
}

.bottom-nav .nav-item:hover {
  color: var(--market-purple-soft);
  background: rgba(91, 52, 127, .12);
}

.bottom-nav .nav-item.active {
  color: var(--market-purple-soft);
  background: linear-gradient(145deg, rgba(91, 52, 127, .2), rgba(91, 52, 127, .12));
  box-shadow: inset 0 0 0 1px rgba(91, 52, 127, .24);
}

.bottom-nav .nav-item.active svg {
  filter: drop-shadow(0 0 7px rgba(91, 52, 127, .48));
}

.bottom-nav .nav-item span {
  font-size: 9px;
  font-weight: 800;
}

.mobile-menu-divider {
  margin: 8px 10px 4px;
  padding-top: 10px;
  border-top: 1px solid var(--border-color);
  color: var(--text-dim);
  font-size: 9px;
  font-weight: 900;
  letter-spacing: .13em;
}

.fab {
  position: fixed;
  z-index: 350;
  right: 36px;
  bottom: 36px;
  width: 52px;
  height: 52px;
  border-radius: 16px;
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, var(--market-purple), var(--market-purple-deep));
  color: white;
  box-shadow: 0 8px 25px rgba(91, 52, 127, 0.45);
  transition: transform 0.2s ease;
}

.fab:hover {
  transform: scale(1.06);
}

/* TOAST FLOATING NOTIFICATION */

.toast {
  position: fixed;
  z-index: 700;
  left: 50%;
  bottom: 85px;
  transform: translateX(-50%);
  max-width: min(90vw, 420px);
  min-height: 40px;
  padding: 10px 16px;
  display: flex;
  align-items: center;
  gap: 8px;
  border-radius: 999px;
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  color: var(--text-main);
  box-shadow: 0 10px 30px rgba(0,0,0,.4);
  font-size: 10px;
  font-weight: 800;
}

/* RESPONSIVE MEDIA QUERIES */

@media (max-width: 1024px) {
  .app-shell {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: 64px minmax(calc(100vh - 64px), 1fr);
  }

  .desktop-sidebar {
    display: none;
  }

  .topbar {
    grid-column: 1;
    grid-row: 1;
    left: 0;
    width: 100%;
  }

  .topbar > .brand {
    display: flex;
  }

  .page {
    grid-column: 1;
    grid-row: 2;
  }

  .bottom-nav {
    display: grid;
  }

  .fab {
    right: auto;
    left: 50%;
    bottom: 38px;
    transform: translateX(-50%);
  }

  .fab:hover {
    transform: translateX(-50%) scale(1.06);
  }

  .desktop-search {
    display: none;
  }

  .mobile-search-button,
  .theme-toggle-btn,
  .notifications-button {
    display: none;
  }

  .mobile-menu-button {
    display: grid;
  }

  .brand {
    min-width: 0;
    font-size: 14px;
  }

  .top-actions {
    gap: 6px;
  }

  .page {
    max-width: 900px;
  }
}

@media (max-width: 820px) {
  .inbox-layout {
    grid-template-columns: 1fr;
    min-height: 0;
  }

  .conversation-panel {
    border-right: 0;
    border-bottom: 1px solid var(--border-color);
    max-height: 350px;
  }

  .chat-panel {
    min-height: 420px;
  }

  .chat-back {
    display: grid;
  }

  .quick-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .commerce-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 700px) {
  .topbar {
    height: 58px;
    padding: 0 10px;
    gap: 8px;
  }

  .brand {
    gap: 7px;
    font-size: 12px;
  }

  .brand > span:last-child {
    max-width: 145px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .brand-mark {
    width: 32px;
    height: 32px;
    flex: 0 0 auto;
  }

  .top-actions {
    gap: 4px;
  }

  .top-icon,
  .profile-trigger {
    width: 36px;
    height: 36px;
    border-radius: 10px;
  }

  .mobile-search-button {
    display: grid;
  }

  .page {
    min-height: calc(100vh - 58px);
    padding: 16px 12px 90px;
  }

  .mobile-menu-backdrop {
    inset-block-start: 58px;
  }

  .mobile-menu {
    right: 8px;
  }

  .community-mobile-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 4px 0 12px;
  }

  .community-mobile-header h1 {
    font-size: 20px;
  }

  .mobile-refresh {
    width: 38px;
    height: 38px;
    display: grid;
    place-items: center;
    border-radius: 10px;
    background: var(--bg-card);
    border: 1px solid var(--border-color);
    color: var(--text-main);
  }

  .page-heading {
    margin-bottom: 18px;
  }

  .page-heading h1,
  .inbox-heading h1 {
    font-size: 22px;
  }

  .inbox-layout {
    grid-template-columns: 1fr;
    min-height: 0;
  }

  .product-grid,
  .quick-grid {
    grid-template-columns: repeat(2,1fr);
  }

  .product-form-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .product-description-field {
    grid-column: 1 / -1;
  }

  .commerce-panel {
    padding: 14px;
  }

  .commerce-panel-heading {
    align-items: flex-start;
  }

  .commerce-panel-heading .secondary-button {
    flex-shrink: 0;
  }

  .commerce-filters label {
    min-width: 0;
    flex: 1;
  }

  .commerce-sort {
    min-width: 0;
    max-width: 45%;
  }

  .profile-card {
    padding: 0 20px 22px;
  }
}

@media (max-width: 420px) {
  .product-grid {
    grid-template-columns: 1fr;
  }

  .quick-grid {
    grid-template-columns: 1fr 1fr;
  }

  .quick-grid button {
    min-height: 110px;
    padding: 14px;
  }

  .commerce-stats {
    gap: 8px;
  }

  .commerce-stat {
    padding: 12px;
  }

  .product-form-grid {
    grid-template-columns: 1fr;
  }

  .product-description-field {
    grid-column: auto;
  }

  .revenue-chart {
    gap: 5px;
  }

  .revenue-column strong {
    font-size: 7px;
  }
}

.theme-dark .storefront-view {
  --bg-card: #30213b;
  --bg-input: #291d33;
  --bg-hover: rgba(91, 52, 127, .14);
  --border-color: rgba(91, 52, 127, .18);
  --border-hover: rgba(91, 52, 127, .5);
  --text-muted: #d3c4e0;
  --text-dim: #b4a1c5;
  --accent: var(--market-purple-soft);
  --accent-secondary: var(--market-purple-soft);
  --accent-glow: 0 12px 30px rgba(91, 52, 127, .25);
}

.theme-light .storefront-view {
  --bg-card: var(--market-surface);
  --bg-input: #fffafd;
  --bg-hover: rgba(91, 52, 127, .16);
  --border-color: var(--market-border);
  --border-hover: rgba(91, 52, 127, .4);
  --text-main: var(--market-purple-deep);
  --text-muted: var(--market-muted);
  --text-dim: rgba(91, 52, 127, .58);
  --accent: var(--market-purple);
  --accent-secondary: var(--market-purple);
  --accent-glow: var(--market-shadow);
}

.storefront-view .page-heading {
  align-items: center;
  margin-bottom: 18px;
  padding: 2px 0 14px;
  border-bottom: 1px solid rgba(91, 52, 127, .08);
}

.storefront-view .page-heading h1 {
  font-size: clamp(28px, 3vw, 36px);
  letter-spacing: -.045em;
  background: linear-gradient(100deg, var(--text-main) 15%, var(--market-purple) 78%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

.storefront-view .page-heading .eyebrow {
  color: var(--market-purple);
  letter-spacing: .18em;
}

.storefront-view .page-heading p {
  max-width: 620px;
  color: var(--text-muted);
  line-height: 1.55;
}

.storefront-banner {
  position: relative;
  min-height: 190px;
  margin-bottom: 22px;
  padding: 28px 32px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  overflow: hidden;
  border: 1px solid rgba(255, 255, 255, .16);
  border-radius: 22px;
  background:
    radial-gradient(ellipse at 82% 12%, rgba(216, 167, 255, .38), transparent 26%),
    radial-gradient(circle at 94% 92%, rgba(244, 175, 221, .18), transparent 22%),
    linear-gradient(112deg, #2b1740 0%, #62408a 52%, #9a4f9c 100%);
  box-shadow: 0 18px 42px rgba(91, 52, 127, .19);
  color: #fff;
}

.storefront-banner::before,
.storefront-banner::after {
  content: "";
  position: absolute;
  border-radius: 999px;
  pointer-events: none;
}

.storefront-banner::before {
  width: 220px;
  height: 220px;
  right: -85px;
  top: -115px;
  border: 1px solid rgba(255, 255, 255, .13);
  box-shadow: 0 0 0 28px rgba(255, 255, 255, .025), 0 0 0 56px rgba(255, 255, 255, .018);
}

.storefront-banner::after {
  width: 7px;
  height: 7px;
  right: 220px;
  bottom: 28px;
  background: rgba(255, 255, 255, .68);
  box-shadow: 24px -24px 0 -2px rgba(255, 255, 255, .32), -18px -54px 0 -2px rgba(255, 255, 255, .22);
}

.theme-dark .storefront-banner {
  background:
    radial-gradient(ellipse at 87% 10%, rgba(91, 52, 127, .18), transparent 34%),
    linear-gradient(112deg, #211629 0%, var(--market-purple-deep) 52%, #211629 100%);
}

.storefront-banner-copy {
  position: relative;
  z-index: 1;
  max-width: 560px;
}

.storefront-kicker,
.storefront-section-kicker {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: rgba(244, 229, 255, .9);
  font-size: 9px;
  font-weight: 850;
  letter-spacing: .14em;
}

.storefront-banner h2 {
  max-width: 510px;
  margin: 11px 0 7px;
  color: #fff;
  font-size: clamp(21px, 3vw, 28px);
  font-weight: 800;
  letter-spacing: -.04em;
  line-height: 1.18;
}

.storefront-banner p {
  max-width: 460px;
  color: rgba(255, 255, 255, .78);
  font-size: 11px;
  line-height: 1.6;
}

.storefront-trust-row {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-top: 12px;
  color: rgba(255, 255, 255, .72);
  font-size: 8px;
  font-weight: 750;
}

.storefront-trust-row span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.storefront-banner-actions {
  position: relative;
  z-index: 1;
  min-width: 150px;
  display: grid;
  justify-items: start;
  gap: 10px;
}

.storefront-service-button {
  min-height: 41px;
  padding: 0 14px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border: 1px solid rgba(255, 255, 255, .3);
  border-radius: 11px;
  background: #fff;
  color: var(--market-purple-deep);
  font-size: 10px;
  font-weight: 800;
  white-space: nowrap;
  box-shadow: 0 7px 18px rgba(91, 52, 127, .15);
  transition: transform .18s ease, box-shadow .18s ease;
}

.storefront-service-button:hover {
  transform: translateY(-2px);
  box-shadow: 0 10px 24px rgba(91, 52, 127, .22);
}

.storefront-banner-note {
  color: rgba(255, 255, 255, .72);
  font-size: 9px;
}

.storefront-decoration {
  position: absolute;
  inset: 0 14% 0 auto;
  width: 200px;
  opacity: .16;
  pointer-events: none;
}

.storefront-decoration span {
  position: absolute;
  display: grid;
  place-items: center;
  color: var(--market-purple-soft);
  border: 1px solid rgba(255, 255, 255, .7);
  border-radius: 18px;
  background: rgba(91, 52, 127, .12);
  transform: rotate(-10deg);
}

.storefront-decoration span:nth-child(1) {
  width: 75px;
  height: 75px;
  top: 43px;
  right: 36px;
}

.storefront-decoration span:nth-child(2) {
  width: 54px;
  height: 54px;
  top: 15px;
  right: 0;
  transform: rotate(9deg);
}

.storefront-decoration span:nth-child(3) {
  width: 43px;
  height: 43px;
  bottom: 12px;
  right: 0;
  transform: rotate(13deg);
}

.product-create-form {
  padding: 21px;
}

.product-create-form .commerce-panel-heading {
  align-items: flex-start;
  margin-bottom: 17px;
}

.product-create-form .commerce-panel-heading h2 {
  margin-top: 5px;
  font-size: 17px;
  letter-spacing: -.02em;
}

.product-create-form .storefront-section-kicker {
  color: var(--accent);
  font-size: 8px;
}

.product-create-form .commerce-panel-heading p {
  font-size: 11px;
}

.product-create-form .product-form-grid label {
  gap: 7px;
  font-size: 10px;
}

.product-create-form .product-form-grid .form-input {
  min-height: 39px;
  padding: 9px 11px;
  font-size: 11px;
}

.storefront-view .search-field-large {
  min-height: 52px;
  margin: 0;
  padding: 0 14px;
  border: 1px solid rgba(91, 52, 127, .12);
  border-radius: 15px;
  background: rgba(255, 255, 255, .86);
  box-shadow: 0 8px 24px rgba(91, 52, 127, .055);
  backdrop-filter: blur(10px);
  transition: border-color .18s ease, box-shadow .18s ease;
}

.storefront-view .search-field-large:focus-within {
  border-color: rgba(91, 52, 127, .46);
  box-shadow: 0 10px 28px rgba(91, 52, 127, .11), 0 0 0 3px rgba(91, 52, 127, .07);
}

.storefront-view .search-field-large > svg {
  flex: 0 0 auto;
  color: var(--accent);
}

.storefront-view .search-field-large input {
  min-width: 0;
  font-size: 12px;
}

.storefront-view .commerce-sort {
  min-height: 36px;
  border-radius: 9px;
  font-size: 10px;
  cursor: pointer;
}

.storefront-categories {
  min-height: 48px;
  margin: 12px 0 14px;
  display: flex;
  align-items: center;
  gap: 7px;
  overflow-x: auto;
  scrollbar-width: thin;
}

.storefront-category {
  flex: 0 0 auto;
  min-height: 34px;
  padding: 0 13px;
  border: 1px solid rgba(91, 52, 127, .12);
  border-radius: 999px;
  background: rgba(255, 255, 255, .82);
  color: var(--text-muted);
  font-size: 10px;
  font-weight: 700;
  transition: color .18s ease, background .18s ease, border-color .18s ease, transform .18s ease;
}

.storefront-category:hover {
  border-color: rgba(91, 52, 127, .32);
  color: var(--accent);
  transform: translateY(-1px);
}

.storefront-category.active {
  border-color: transparent;
  background: linear-gradient(135deg, var(--market-purple-deep), var(--market-purple));
  color: #fff;
  box-shadow: 0 6px 16px rgba(91, 52, 127, .2);
}

.storefront-listing-category {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 38px;
  padding-inline: 15px;
}

.storefront-listing-category svg {
  opacity: .82;
}

.storefront-result-count {
  flex: 0 0 auto;
  margin-left: auto;
  padding-left: 8px;
  color: var(--text-dim);
  font-size: 10px;
  white-space: nowrap;
}

.page:has(> .storefront-view) {
  max-width: none;
}

.storefront-view {
  width: 100%;
  min-width: 0;
}

.storefront-view .product-grid {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 205px), 1fr));
  width: 100%;
  min-width: 0;
  justify-content: stretch;
  gap: 14px;
}

.storefront-view .product-card {
  min-width: 0;
  display: flex;
  flex-direction: column;
  border-color: var(--border-color);
  border-radius: 14px;
  background: var(--bg-card);
  box-shadow: 0 5px 18px rgba(91, 52, 127, .045);
  transition: transform .2s ease, border-color .2s ease, box-shadow .2s ease;
}

.storefront-view .product-card:hover {
  transform: translateY(-2px);
  border-color: var(--border-hover);
  box-shadow: 0 9px 22px rgba(91, 52, 127, .1);
}

.storefront-view .product-image {
  position: relative;
  width: 100%;
  height: clamp(116px, 12vw, 144px);
  aspect-ratio: auto;
  flex: 0 0 auto;
  background:
    radial-gradient(ellipse at 50% 40%, rgba(91, 52, 127, .13), transparent 65%),
    var(--bg-input);
}

.storefront-view .product-image img {
  object-fit: contain;
  padding: 4px;
}

.storefront-view .product-image .storefront-wishlist-toggle {
  position: absolute;
  top: 6px;
  right: 6px;
  z-index: 2;
  width: 27px;
  height: 27px;
  min-height: 27px;
  margin: 0;
  padding: 0;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: rgba(255, 255, 255, .94);
  color: var(--market-purple);
}

.storefront-view .product-image .storefront-contact-button {
  position: absolute;
  left: 6px;
  bottom: 6px;
  z-index: 2;
  width: 25px;
  height: 25px;
  padding: 0;
  display: grid;
  place-items: center;
  border: 1px solid rgba(255, 255, 255, .7);
  border-radius: 50%;
  background: rgba(255, 255, 255, .94);
  color: var(--market-purple);
}

.storefront-view .product-image .storefront-compare-toggle {
  position: absolute;
  right: 6px;
  bottom: 6px;
  z-index: 2;
  width: 25px;
  height: 25px;
  min-height: 25px;
  padding: 0;
  display: grid;
  place-items: center;
  border: 1px solid rgba(255, 255, 255, .7);
  border-radius: 50%;
  background: rgba(255, 255, 255, .94);
  color: var(--market-purple);
}

.product-image-placeholder {
  display: grid;
  justify-items: center;
  gap: 8px;
  color: var(--text-dim);
}

.product-image-placeholder span {
  font-size: 9px;
}

.product-availability {
  position: absolute;
  top: 9px;
  left: 9px;
  padding: 4px 7px;
  border: 1px solid rgba(255, 255, 255, .55);
  border-radius: 999px;
  background: rgba(255, 255, 255, .92);
  color: var(--market-purple);
  font-size: 8px;
  font-weight: 800;
  box-shadow: 0 2px 8px rgba(91, 52, 127, .08);
}

.product-availability.unavailable {
  color: var(--market-purple-deep);
}

.storefront-view .product-info {
  flex: 1;
  min-width: 0;
  padding: 6px 9px 8px;
  display: flex;
  flex-direction: column;
  align-items: stretch;
}

.storefront-view .product-info .product-category-label {
  color: var(--accent);
  font-size: 8px;
  font-weight: 800;
  letter-spacing: .06em;
  text-transform: uppercase;
}

.storefront-view .product-info h3 {
  display: -webkit-box;
  max-height: 1.2em;
  margin: 2px 0;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 1;
  font-size: 14px;
  line-height: 1.2;
}

.storefront-view .product-info p {
  display: -webkit-box;
  max-height: 1.3em;
  margin-bottom: 2px;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 1;
  font-size: 11px;
  line-height: 1.3;
}

.storefront-view .product-commerce-row {
  min-width: 0;
  margin-bottom: 2px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 3px;
}

.product-price-row {
  min-height: 24px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 4px 6px;
}

.storefront-view .product-info .product-price-row {
  min-width: 0;
  min-height: 18px;
  flex: 0 1 auto;
  align-items: center;
  gap: 2px;
}

.storefront-view .product-info .product-price-row strong {
  margin: 0;
  color: var(--text-main);
  font-size: 11px;
  font-weight: 850;
  letter-spacing: -.02em;
}

.storefront-view .product-info .product-price-row del {
  font-size: 8px;
}

.storefront-view .product-info .product-rating-summary {
  min-width: 0;
  min-height: 18px;
  flex: 0 0 auto;
  white-space: nowrap;
}

.storefront-view .product-stock-seller-row {
  min-width: 0;
  margin-bottom: 2px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 3px;
}

.storefront-view .product-stock-seller-row .product-seller-name {
  min-width: 0;
  flex: 1 1 auto;
  margin: 0;
}

.storefront-view .product-info .commerce-stock {
  min-width: 0;
  flex: 0 1 auto;
  margin: 0;
  max-width: 58%;
  padding: 2px 3px;
  border-radius: 999px;
  background: rgba(91, 52, 127, .09);
  font-size: 7px !important;
  line-height: 1.2;
  text-align: center;
  white-space: normal;
}

.storefront-view .product-info .commerce-stock.low {
  background: rgba(91, 52, 127, .1);
}

.storefront-view .product-seller-name {
  display: block;
  max-width: 100%;
  overflow: hidden;
  color: var(--text-dim);
  font-size: 7px;
  font-weight: 600;
  letter-spacing: normal;
  line-height: 1.25;
  text-overflow: ellipsis;
  text-transform: none;
  white-space: nowrap;
}

.storefront-view .buyer-order-controls {
  grid-template-columns: minmax(0, 1fr);
  align-items: end;
  gap: 4px;
  margin: 2px 0 3px;
}

.storefront-view .buyer-order-controls.has-variants {
  grid-template-columns: minmax(0, 1fr);
}

.storefront-view .buyer-order-controls label {
  grid-template-columns: minmax(0, 1fr) 46px;
  align-items: center;
  min-width: 0;
  gap: 4px;
  font-size: 8px;
}

.storefront-view .buyer-order-controls.has-variants label:first-child {
  grid-template-columns: minmax(0, 1fr);
}

.storefront-view .inventory-edit label {
  gap: 5px;
}

.storefront-view .buyer-order-controls .form-input {
  height: 30px;
  min-height: 30px;
  padding: 3px 5px;
  font-size: 9px;
}

.storefront-view .inventory-edit .form-input {
  min-height: 36px;
  padding: 7px 9px;
  font-size: 10px;
}

.storefront-view .product-info .primary-button,
.storefront-view .product-info .secondary-button {
  height: 30px;
  min-height: 30px;
  border-radius: 9px;
  padding: 0 5px;
  font-size: 8px;
}

.storefront-view .product-info > .secondary-button {
  margin-top: 3px;
}

.storefront-view .wishlist-toggle {
  width: fit-content;
  max-width: 100%;
  height: 27px;
  min-height: 27px;
  margin-top: 2px;
  padding: 0 6px;
  gap: 3px;
  font-size: 7px;
}

.storefront-view .buyer-shop-actions {
  grid-template-columns: 36px repeat(2, minmax(0, 1fr));
  align-items: end;
  margin-top: 3px;
  gap: 3px;
}

.storefront-view .storefront-quantity-control {
  min-width: 0;
  display: grid;
  grid-template-rows: 9px 26px;
  gap: 2px;
  color: var(--text-muted);
  font-size: 7px;
  font-weight: 700;
  text-align: center;
}

.storefront-view .storefront-quantity-control .form-input {
  width: 100%;
  height: 26px;
  min-height: 26px;
  padding: 0 1px;
  font-size: 8px;
  text-align: center;
}

.storefront-view .buyer-shop-actions .secondary-button,
.storefront-view .buyer-shop-actions .primary-button {
  min-width: 0;
  height: 35px;
  min-height: 35px;
  padding: 0 2px;
  gap: 2px;
  font-size: 7px;
  white-space: nowrap;
}

.storefront-view .product-create-form .primary-button {
  min-height: 40px;
  padding: 0 16px;
  border-radius: 11px;
  font-size: 11px;
}

@media (max-width: 600px) {
  .storefront-view .page-heading {
    align-items: flex-start;
  }

  .storefront-view .product-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }

  .storefront-view .page-heading h1 {
    font-size: 27px;
  }

  .storefront-view .page-heading p {
    max-width: 100%;
  }

  .storefront-banner {
    min-height: 0;
    padding: 21px;
    align-items: flex-start;
    flex-direction: column;
    gap: 17px;
  }

  .storefront-banner h2 {
    max-width: 360px;
    font-size: 22px;
  }

  .storefront-banner-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
  }

  .storefront-decoration {
    inset-inline-end: 1%;
    opacity: .1;
  }

  .storefront-view .search-field-large {
    display: grid;
    grid-template-columns: 17px minmax(0, 1fr);
    gap: 8px 7px;
    min-height: 0;
    height: auto;
    padding: 9px;
  }

  .storefront-view .commerce-sort {
    grid-column: 1 / -1;
    width: 100%;
    min-width: 0;
    max-width: none;
    padding: 0 9px;
  }

  .storefront-result-count {
    margin-left: 0;
  }
}

@media (max-width: 360px) {
  .storefront-view .product-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

.home-discovery-panel {
  margin-top: 20px;
}

.home-discovery-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.home-discovery-card {
  min-width: 0;
  padding: 10px;
  display: flex;
  align-items: center;
  gap: 11px;
  border: 1px solid var(--border-color);
  border-radius: 13px;
  color: var(--text-main);
  text-align: left;
  background: var(--bg-card);
  transition: border-color .2s ease, transform .2s ease;
}

.home-discovery-card:hover {
  transform: translateY(-2px);
  border-color: var(--border-hover);
}

.home-discovery-image {
  width: 48px;
  height: 48px;
  flex: none;
  display: grid;
  place-items: center;
  overflow: hidden;
  border-radius: 11px;
  color: var(--accent);
  background: var(--bg-hover);
}

.home-discovery-image img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.home-discovery-copy {
  min-width: 0;
  flex: 1;
  display: grid;
  gap: 4px;
}

.home-discovery-copy strong,
.home-discovery-copy small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.home-discovery-copy strong {
  color: var(--text-main);
  font-size: 11px;
}

.home-discovery-copy small {
  color: var(--text-muted);
  font-size: 9px;
}

.home-discovery-card > svg {
  flex: none;
  color: var(--text-dim);
}

.wishlist-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 13px;
}

.wishlist-card {
  min-width: 0;
  padding: 13px;
  border: 1px solid var(--border-color);
  border-radius: 15px;
  background: var(--bg-card);
}

.wishlist-product-main {
  width: 100%;
  padding: 0;
  display: flex;
  align-items: center;
  gap: 12px;
  color: var(--text-main);
  text-align: left;
  background: transparent;
}

.wishlist-product-image {
  width: 72px;
  height: 72px;
  flex: none;
  display: grid;
  place-items: center;
  overflow: hidden;
  border-radius: 12px;
  color: var(--accent);
  background: var(--bg-hover);
}

.wishlist-product-image img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.wishlist-product-copy {
  min-width: 0;
  flex: 1;
  display: grid;
  gap: 4px;
}

.wishlist-product-copy strong,
.wishlist-product-copy small,
.wishlist-product-copy span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wishlist-product-copy strong {
  color: var(--text-main);
  font-size: 12px;
}

.wishlist-product-copy small,
.wishlist-product-copy span {
  color: var(--text-muted);
  font-size: 9px;
}

.wishlist-product-copy b {
  color: var(--accent);
  font-size: 11px;
}

.wishlist-product-main > svg {
  flex: none;
  color: var(--text-dim);
}

.wishlist-remove {
  min-height: 34px;
  margin-top: 11px;
  padding: 0 10px;
  display: flex;
  align-items: center;
  gap: 6px;
  border: 1px solid var(--border-color);
  border-radius: 9px;
  color: var(--danger);
  background: transparent;
  font-size: 9px;
  font-weight: 700;
}

.wishlist-toggle {
  min-height: 33px;
  margin-top: 8px;
  padding: 0 9px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 1px solid var(--border-color);
  border-radius: 9px;
  color: var(--text-muted);
  background: var(--bg-input);
  font-size: 9px;
  font-weight: 700;
}

.wishlist-toggle.saved {
  border-color: rgba(91, 52, 127, .3);
  color: var(--market-purple);
  background: rgba(91, 52, 127, .08);
}

.wishlist-toggle.saved svg {
  fill: currentColor;
}

.address-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(280px, .85fr);
  align-items: start;
  gap: 16px;
}

.address-list-panel,
.address-form,
.password-settings {
  min-width: 0;
  padding: 17px;
}

.address-list {
  display: grid;
  gap: 10px;
}

.address-card {
  padding: 13px;
  border: 1px solid var(--border-color);
  border-radius: 13px;
  background: var(--bg-input);
}

.address-card-top {
  display: flex;
  align-items: center;
  gap: 9px;
}

.address-icon {
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  border-radius: 10px;
  color: var(--accent);
  background: var(--bg-hover);
}

.address-card-top > div {
  display: flex;
  align-items: center;
  gap: 8px;
}

.address-card-top strong {
  color: var(--text-main);
  font-size: 11px;
}

.address-default-badge {
  padding: 4px 7px;
  border-radius: 999px;
  color: var(--green);
  background: rgba(91, 52, 127, .1);
  font-size: 8px;
  font-weight: 750;
}

.address-card p {
  margin: 8px 0 0;
  color: var(--text-muted);
  font-size: 9px;
  line-height: 1.6;
}

.address-actions {
  margin-top: 11px;
  display: flex;
  gap: 12px;
}

.text-button {
  padding: 0;
  color: var(--accent);
  background: transparent;
  font-size: 9px;
  font-weight: 750;
}

.text-button.danger-text {
  color: var(--danger);
}

.address-form {
  display: grid;
  gap: 12px;
}

.address-form > label,
.address-city-grid > label,
.password-settings > label {
  display: grid;
  gap: 6px;
  color: var(--text-muted);
  font-size: 9px;
  font-weight: 700;
}

.address-form .form-input,
.password-settings .form-input {
  width: 100%;
  min-height: 39px;
  padding: 9px 10px;
  color: var(--text-main);
  font-size: 10px;
}

.address-city-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.address-default-toggle {
  display: flex !important;
  align-items: center;
  gap: 8px !important;
  color: var(--text-muted);
  font-size: 9px;
}

.address-default-toggle input {
  accent-color: var(--accent);
}

.address-form-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.address-limit-note {
  color: var(--danger);
  font-size: 9px;
}

.password-settings {
  margin-top: 18px;
  display: grid;
  gap: 12px;
}

.password-settings .commerce-panel-heading > svg {
  color: var(--accent);
}

.password-settings .primary-button {
  justify-self: start;
}

.checkout-backdrop {
  align-items: center;
}

.checkout-modal {
  max-width: 520px;
}

.checkout-summary {
  margin: 17px 18px 0;
  padding: 12px;
  display: flex;
  align-items: center;
  gap: 12px;
  border: 1px solid var(--border-color);
  border-radius: 13px;
  background: var(--bg-input);
}

.checkout-summary > img,
.checkout-summary > span {
  width: 63px;
  height: 63px;
  flex: none;
  display: grid;
  place-items: center;
  overflow: hidden;
  border-radius: 11px;
  color: var(--accent);
  background: var(--bg-hover);
  object-fit: cover;
}

.checkout-summary > div {
  min-width: 0;
  display: grid;
  gap: 5px;
}

.checkout-summary strong {
  overflow: hidden;
  color: var(--text-main);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.checkout-summary small {
  color: var(--text-muted);
  font-size: 9px;
}

.checkout-summary b {
  color: var(--accent);
  font-size: 10px;
}

.checkout-form {
  padding: 18px;
  display: grid;
  gap: 13px;
}

.checkout-form > label {
  display: grid;
  gap: 6px;
  color: var(--text-muted);
  font-size: 10px;
  font-weight: 700;
}

.checkout-form .form-input {
  width: 100%;
  min-height: 40px;
  padding: 8px 10px;
  color: var(--text-main);
  font-size: 10px;
}

.checkout-address-note {
  padding: 10px;
  display: grid;
  gap: 8px;
  border: 1px solid var(--border-color);
  border-radius: 10px;
  color: var(--text-muted);
  background: var(--bg-input);
  font-size: 9px;
  line-height: 1.6;
}

.checkout-total {
  padding: 12px 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-top: 1px solid var(--border-color);
  color: var(--text-muted);
  font-size: 11px;
}

.checkout-total strong {
  color: var(--text-main);
  font-size: 15px;
}

.checkout-payment-note {
  padding: 9px 10px;
  border-radius: 9px;
  color: var(--text-muted);
  background: var(--bg-input);
  font-size: 9px;
  line-height: 1.5;
}

.checkout-form .form-error {
  margin: 0;
}

@media (max-width: 820px) {
  .address-layout {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 600px) {
  .home-discovery-grid,
  .wishlist-grid {
    grid-template-columns: 1fr;
  }

  .checkout-backdrop {
    align-items: flex-end;
    padding: 10px;
  }

  .checkout-modal {
    max-height: calc(100dvh - 20px);
    border-radius: 18px;
  }

  .address-list-panel,
  .address-form,
  .password-settings {
    padding: 13px;
  }

  .checkout-summary {
    margin-inline: 13px;
  }

  .checkout-form {
    padding: 14px;
  }
}

.buyer-shop-actions {
  margin-top: 8px;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 7px;
}

.buyer-shop-actions .secondary-button,
.compare-toggle {
  min-width: 0;
  min-height: 34px;
  padding: 0 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  font-size: 9px;
  white-space: nowrap;
}

.compare-toggle {
  border: 1px solid var(--border-color);
  border-radius: 9px;
  color: var(--text-muted);
  background: var(--bg-input);
  font-weight: 700;
}

.compare-toggle.selected {
  border-color: var(--border-hover);
  color: var(--accent);
  background: var(--bg-hover);
}

.compare-open-button {
  min-height: 32px;
  padding: 0 10px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border: 1px solid var(--border-color);
  border-radius: 999px;
  color: var(--accent);
  background: var(--bg-card);
  font-size: 9px;
  font-weight: 750;
}

.cart-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(280px, 340px);
  align-items: start;
  gap: 20px;
}

.cart-items-panel,
.cart-checkout-panel {
  min-width: 0;
  padding: 22px;
  border: 1px solid var(--border-color);
  border-radius: 18px;
  background: var(--bg-card);
  box-shadow: 0 12px 32px rgba(91, 52, 127, .06);
}

.cart-checkout-panel {
  position: sticky;
  top: 82px;
  display: grid;
  gap: 16px;
}

.cart-view .page-heading {
  align-items: center;
  margin-bottom: 22px;
}

.cart-view .page-heading h1 {
  color: var(--market-purple-deep);
  font-size: clamp(26px, 3vw, 34px);
  letter-spacing: -.04em;
}

.cart-view .page-heading p {
  max-width: 620px;
  font-size: 13px;
}

.cart-continue {
  min-height: 42px;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  border-radius: 11px;
  white-space: nowrap;
}

.cart-items-panel .commerce-panel-heading {
  align-items: center;
  margin-bottom: 14px;
}

.cart-items-panel .commerce-panel-heading h2,
.cart-checkout-panel .commerce-panel-heading h2 {
  display: flex;
  align-items: center;
  gap: 9px;
  color: var(--market-purple-deep);
  font-size: 17px;
  letter-spacing: -.02em;
}

.cart-items-panel .commerce-panel-heading p,
.cart-checkout-panel .commerce-panel-heading p {
  margin-top: 5px;
  font-size: 11px;
  line-height: 1.5;
}

.cart-count-pill {
  min-width: 24px;
  height: 24px;
  display: inline-grid;
  place-items: center;
  padding: 0 7px;
  border-radius: 999px;
  color: var(--market-purple);
  background: rgba(91, 52, 127, .18);
  font-size: 11px;
  font-weight: 800;
}

.cart-items-list {
  display: grid;
}

.cart-item {
  min-width: 0;
  padding: 19px 0;
  display: grid;
  grid-template-columns: 88px minmax(0, 1fr) 118px 100px 32px;
  align-items: center;
  gap: 16px;
  border-top: 1px solid var(--border-color);
  transition: background .2s ease, opacity .2s ease;
}

.cart-item.unavailable {
  opacity: .7;
}

.cart-item-image {
  width: 88px;
  height: 88px;
  display: grid;
  place-items: center;
  overflow: hidden;
  border: 1px solid var(--market-border);
  border-radius: 14px;
  color: var(--market-purple);
  background: var(--market-bg);
}

.cart-item-image img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform .3s ease;
}

.cart-item:hover .cart-item-image img {
  transform: scale(1.04);
}

.cart-item-details {
  min-width: 0;
  display: grid;
  gap: 6px;
}

.cart-item-details strong,
.cart-item-details small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cart-item-details strong {
  color: var(--market-purple-deep);
  font-size: 14px;
  font-weight: 750;
  line-height: 1.35;
}

.cart-item-details small {
  color: var(--text-muted);
  font-size: 11px;
}

.cart-item-details .cart-variant {
  color: var(--market-muted);
}

.cart-price-line {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 8px;
}

.cart-item-details b {
  color: var(--market-purple);
  font-size: 14px;
  font-weight: 800;
}

.cart-price-line del {
  color: var(--market-muted);
  font-size: 11px;
}

.cart-discount {
  padding: 3px 6px;
  border-radius: 5px;
  color: var(--market-purple);
  background: rgba(91, 52, 127, .18);
  font-size: 9px;
  font-weight: 800;
}

.cart-stock-note {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--market-purple);
  font-size: 10px;
  font-weight: 650;
}

.cart-stock-note > span {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.cart-save-later {
  width: max-content;
  min-height: 28px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 0;
  color: var(--market-muted);
  background: transparent;
  font-size: 10px;
  font-weight: 650;
  transition: color .18s ease;
}

.cart-save-later:hover:not(:disabled) {
  color: var(--market-purple);
}

.cart-save-later:disabled {
  cursor: wait;
}

.cart-line-total {
  color: var(--market-purple-deep);
  font-size: 13px;
  font-weight: 750;
}

.cart-unavailable-note {
  color: var(--danger);
  font-size: 10px;
  font-weight: 700;
}

.cart-quantity {
  display: grid;
  gap: 7px;
  color: var(--text-muted);
  font-size: 10px;
  font-weight: 650;
}

.cart-quantity-control {
  min-height: 38px;
  display: grid;
  grid-template-columns: 34px minmax(32px, 1fr) 34px;
  align-items: center;
  overflow: hidden;
  border: 1px solid var(--market-border);
  border-radius: 10px;
  background: #fff;
}

.cart-quantity-control button {
  height: 36px;
  display: grid;
  place-items: center;
  color: var(--market-muted);
  background: #fffafd;
  transition: color .18s ease, background .18s ease;
}

.cart-quantity-control button:not(:disabled):hover {
  color: var(--market-purple);
  background: rgba(91, 52, 127, .18);
}

.cart-quantity-control button:disabled {
  color: var(--market-muted);
  cursor: not-allowed;
}

.cart-quantity-control .form-input {
  width: 100%;
  min-width: 0;
  min-height: 36px;
  padding: 4px 0;
  border: 0;
  border-radius: 0;
  color: var(--market-purple-deep);
  background: transparent;
  text-align: center;
  font-size: 12px;
  font-weight: 750;
  appearance: textfield;
  -moz-appearance: textfield;
}

.cart-quantity-control input::-webkit-outer-spin-button,
.cart-quantity-control input::-webkit-inner-spin-button {
  margin: 0;
  -webkit-appearance: none;
}

.cart-line-total {
  text-align: right;
}

.cart-remove {
  min-width: 32px;
  min-height: 32px;
  display: grid;
  place-items: center;
  border: 1px solid transparent;
  border-radius: 9px;
  color: var(--market-muted);
  background: transparent;
  transition: color .18s ease, border-color .18s ease, background .18s ease;
}

.cart-remove:hover {
  border-color: rgba(91, 52, 127, .22);
  color: var(--market-purple-deep);
  background: var(--market-bg);
}

.cart-remove-mobile {
  display: none;
}

.cart-undo {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 12px;
  padding: 11px 13px;
  border-radius: 10px;
  color: var(--market-purple-deep);
  background: var(--market-bg);
  font-size: 12px;
}

.cart-undo button {
  color: var(--market-purple);
  background: none;
  font-size: 12px;
  font-weight: 800;
}

.cart-address-select {
  display: grid;
  gap: 8px;
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 700;
}

.cart-address-select .form-input {
  width: 100%;
  min-height: 43px;
  padding: 9px 11px;
  color: var(--text-main);
  font-size: 12px;
  border-radius: 10px;
}

.cart-address-select small {
  font-size: 10px;
  line-height: 1.5;
}

.cart-delivery-estimate {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--market-border);
  border-radius: 11px;
  background: var(--market-bg);
  font-size: 11px;
}

.cart-delivery-estimate span {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: var(--market-muted);
}

.cart-delivery-estimate svg {
  color: var(--market-purple);
}

.cart-delivery-estimate strong {
  color: var(--market-purple-deep);
  white-space: nowrap;
}

.cart-total-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  color: var(--text-muted);
  font-size: 12px;
}

.cart-total-row strong {
  color: var(--text-main);
  font-size: 12px;
}

.cart-savings-row,
.cart-savings-row strong {
  color: var(--market-purple);
}

.cart-grand-total {
  padding-top: 15px;
  border-top: 1px solid var(--border-color);
  color: var(--text-main);
  font-size: 13px;
  font-weight: 750;
}

.cart-grand-total strong {
  color: var(--market-purple);
  font-size: 19px;
  letter-spacing: -.03em;
}

.cart-checkout-panel .checkout-payment-note {
  margin: -5px 0 0;
  color: var(--market-muted);
  font-size: 10px;
  line-height: 1.55;
}

.cart-checkout-trust {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  color: var(--market-muted);
  font-size: 10px;
  line-height: 1.5;
}

.cart-checkout-trust svg {
  flex: 0 0 auto;
  color: var(--market-purple);
}

.cart-primary-action {
  min-height: 48px;
  border-radius: 11px;
  background: var(--market-purple);
  box-shadow: 0 7px 16px rgba(91, 52, 127, .2);
  font-size: 13px;
  font-weight: 800;
  transition: transform .18s ease, box-shadow .18s ease, background .18s ease;
}

.cart-primary-action:hover:not(:disabled) {
  transform: translateY(-1px);
  background: var(--market-purple-deep);
  box-shadow: 0 10px 20px rgba(91, 52, 127, .25);
}

.cart-mobile-checkout {
  display: none;
}

.cart-loading {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(280px, 340px);
  gap: 20px;
}

.cart-loading-card,
.cart-loading-summary {
  min-height: 180px;
  border: 1px solid var(--market-border);
  border-radius: 18px;
  background: linear-gradient(100deg, var(--market-bg) 25%, var(--market-bg) 40%, var(--market-bg) 60%);
  background-size: 220% 100%;
  animation: skeleton 1.5s ease-in-out infinite;
}

.cart-loading-summary {
  min-height: 310px;
}

.cart-loading > span {
  position: absolute;
  left: 18px;
  bottom: 16px;
  color: var(--market-muted);
  font-size: 12px;
}

.cart-view .empty-state {
  padding: 64px 24px;
  border: 1px solid var(--market-border);
  border-radius: 18px;
  background: #fff;
  box-shadow: 0 12px 32px rgba(91, 52, 127, .05);
}

.compare-panel {
  overflow-x: auto;
  padding: 16px;
}

.compare-grid {
  min-width: max-content;
  display: grid;
  grid-template-columns: 110px repeat(4, minmax(145px, 1fr));
  gap: 8px;
}

.compare-label-column,
.compare-product-column {
  min-width: 0;
  display: grid;
  grid-template-rows: 92px 34px repeat(5, 40px) minmax(70px, auto);
  gap: 7px;
}

.compare-label-column {
  align-content: start;
  color: var(--text-muted);
  font-size: 9px;
}

.compare-label-column strong {
  display: flex;
  align-items: center;
  color: var(--text-main);
  font-size: 10px;
}

.compare-label-column span {
  display: flex;
  align-items: center;
  border-top: 1px solid var(--border-color);
}

.compare-product-column {
  position: relative;
  padding: 9px;
  border: 1px solid var(--border-color);
  border-radius: 12px;
  background: var(--bg-input);
  color: var(--text-muted);
  font-size: 9px;
}

.compare-remove {
  width: 25px;
  height: 25px;
  position: absolute;
  top: 5px;
  right: 5px;
  z-index: 1;
  display: grid;
  place-items: center;
  border-radius: 8px;
  color: var(--danger);
  background: var(--bg-card);
}

.compare-product-image {
  width: 100%;
  height: 92px;
  display: grid;
  place-items: center;
  overflow: hidden;
  border-radius: 9px;
  color: var(--accent);
  background: var(--bg-hover);
}

.compare-product-image img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.compare-product-column > strong {
  align-self: center;
  overflow: hidden;
  color: var(--text-main);
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 10px;
}

.compare-product-column > b,
.compare-product-column > span:not(.compare-product-image) {
  min-height: 32px;
  display: flex;
  align-items: center;
  border-top: 1px solid var(--border-color);
}

.compare-product-column > b {
  color: var(--accent);
  font-size: 10px;
}

.compare-product-column > p {
  padding-top: 8px;
  border-top: 1px solid var(--border-color);
  color: var(--text-muted);
  font-size: 8px;
  line-height: 1.6;
}

@media (max-width: 900px) {
  .cart-layout {
    grid-template-columns: 1fr;
  }

  .cart-checkout-panel {
    position: static;
  }

  .cart-loading {
    grid-template-columns: 1fr;
  }

  .cart-loading-summary {
    display: none;
  }
}

@media (max-width: 600px) {
  .buyer-shop-actions {
    grid-template-columns: 1fr;
  }

  .cart-items-panel,
  .cart-checkout-panel {
    padding: 16px;
    border-radius: 15px;
  }

  .cart-item {
    grid-template-columns: 70px minmax(0, 1fr) 32px;
    align-items: start;
    gap: 12px;
    padding: 16px 0;
  }

  .cart-item-image {
    width: 70px;
    height: 70px;
    border-radius: 12px;
  }

  .cart-item-details strong {
    font-size: 13px;
  }

  .cart-item-details small {
    font-size: 10px;
  }

  .cart-quantity {
    grid-column: 2;
    grid-row: 2;
    width: max-content;
    margin-top: 3px;
  }

  .cart-quantity-control {
    grid-template-columns: 36px 38px 36px;
  }

  .cart-quantity-control button {
    height: 38px;
  }

  .cart-quantity-control .form-input {
    min-height: 38px;
  }

  .cart-line-total {
    grid-column: 2;
    grid-row: 3;
    text-align: left;
  }

  .cart-remove-desktop {
    display: none;
  }

  .cart-remove-mobile {
    width: max-content;
    min-height: 34px;
    display: inline-flex;
    grid-column: 1 / -1;
    align-items: center;
    gap: 6px;
    padding: 0 8px;
    font-size: 11px;
  }

  .cart-view .page-heading {
    align-items: flex-start;
    flex-direction: column;
    gap: 12px;
    margin-bottom: 18px;
  }

  .cart-view .page-heading p {
    font-size: 12px;
  }

  .cart-items-panel .commerce-panel-heading h2,
  .cart-checkout-panel .commerce-panel-heading h2 {
    font-size: 15px;
  }

  .cart-checkout-panel .cart-primary-action {
    display: none;
  }

  .cart-mobile-checkout {
    position: fixed;
    z-index: 250;
    right: 0;
    bottom: calc(64px + env(safe-area-inset-bottom));
    left: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px max(16px, calc((100vw - 600px) / 2));
    border-top: 1px solid var(--market-border);
    background: rgba(255, 255, 255, .97);
    box-shadow: 0 -8px 24px rgba(91, 52, 127, .08);
    backdrop-filter: blur(14px);
  }

  .cart-mobile-checkout > div {
    min-width: 0;
    display: grid;
    gap: 3px;
  }

  .cart-mobile-checkout > div span {
    color: var(--market-muted);
    font-size: 10px;
  }

  .cart-mobile-checkout > div strong {
    color: var(--market-purple-deep);
    font-size: 15px;
    white-space: nowrap;
  }

  .cart-mobile-checkout .primary-button {
    min-height: 42px;
    padding: 0 15px;
    border-radius: 10px;
    background: var(--market-purple);
    font-size: 11px;
    font-weight: 800;
    white-space: nowrap;
  }

  .cart-layout {
    padding-bottom: 76px;
  }

  .cart-continue {
    min-height: 38px;
  }

  .cart-loading {
    grid-template-columns: 1fr;
  }

  .cart-loading-card {
    min-height: 150px;
  }

  .cart-view .empty-state {
    padding: 42px 18px;
  }
}

.buyer-offers-heading {
  margin: 0 0 20px;
  padding: 22px 24px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-card);
  background: var(--bg-card);
  box-shadow: var(--market-shadow);
}

.buyer-offers-heading > span {
  color: var(--accent);
  font-size: 10px;
  font-weight: 800;
  letter-spacing: .14em;
}

.buyer-offers-heading h1 {
  margin: 7px 0 5px;
  color: var(--text-main);
  font-size: clamp(22px, 3vw, 30px);
}

.buyer-offers-heading p {
  margin: 0;
  color: var(--text-muted);
  font-size: 13px;
  line-height: 1.6;
}

.buyer-experience {
  background-image: none;
}

.buyer-experience .desktop-sidebar {
  overflow-y: auto;
  min-height: 0;
  background:
    radial-gradient(ellipse at 10% 0%, rgba(201, 167, 240, .18), transparent 44%),
    linear-gradient(180deg, #5B347F 0%, #7543A5 100%);
  border-right-color: rgba(201, 167, 240, .22);
}

.buyer-experience .sidebar-brand {
  margin-bottom: 26px;
  color: #FFFFFF;
}

.buyer-experience .sidebar-brand small,
.buyer-experience .sidebar-section-label {
  color: rgba(255, 247, 252, .68);
}

.buyer-experience .sidebar-navigation .nav-item,
.buyer-experience .sidebar-bottom > .nav-item {
  color: rgba(255, 247, 252, .78);
}

.buyer-experience .sidebar-navigation .nav-item.active {
  background: rgba(255, 255, 255, .14);
  color: #FFFFFF;
  box-shadow: inset 3px 0 #C9A7F0;
}

.buyer-experience .sidebar-navigation .nav-item:hover,
.buyer-experience .sidebar-bottom > .nav-item:hover {
  background: rgba(255, 255, 255, .1);
  color: #FFFFFF;
}

.buyer-experience .topbar {
  gap: 16px;
  box-shadow: 0 5px 22px rgba(91, 52, 127, .06);
}

.buyer-experience .desktop-search {
  flex: 1 1 320px;
  width: min(540px, 52vw);
  max-width: 540px;
  border-radius: 14px;
  transition: border-color var(--market-motion-fast), box-shadow var(--market-motion-fast);
}

.buyer-experience .desktop-search:focus-within {
  border-color: var(--market-purple-soft);
  box-shadow: 0 0 0 3px rgba(201, 167, 240, .18);
}

.buyer-experience .desktop-search input {
  font-size: 12px;
}

.buyer-experience .seller-portal-top-link {
  min-height: 38px;
  color: var(--text-muted);
  background: transparent;
  border-color: var(--border-color);
  font-size: 10px;
  font-weight: 700;
  transition: color var(--market-motion-fast), border-color var(--market-motion-fast), background var(--market-motion-fast);
}

.buyer-experience .seller-portal-top-link:hover {
  color: var(--accent);
  border-color: var(--market-purple-soft);
  background: var(--bg-hover);
}

.buyer-experience .top-icon,
.buyer-experience .profile-trigger {
  width: 38px;
  height: 38px;
  border-radius: 13px;
}

.buyer-experience .profile-dropdown {
  width: min(270px, calc(100vw - 20px));
  max-height: min(80vh, 560px);
  overflow-y: auto;
  border-color: var(--border-color);
}

.buyer-experience .profile-dropdown > button {
  min-height: 42px;
  font-size: 12px;
}

.buyer-experience > .page {
  max-width: 1180px;
}

.buyer-experience > .page:has(> .storefront-view) {
  max-width: none;
}

.buyer-experience .bottom-nav {
  background: var(--bg-panel);
  border-color: var(--border-color);
  box-shadow: 0 -8px 26px rgba(91, 52, 127, .12);
  backdrop-filter: blur(18px);
  height: calc(64px + env(safe-area-inset-bottom));
  padding-bottom: env(safe-area-inset-bottom);
}

.buyer-experience .bottom-nav .nav-item.active {
  color: var(--accent);
  background: var(--bg-hover);
  box-shadow: none;
}

.buyer-experience .mobile-menu {
  max-height: calc(100dvh - 76px);
  overflow-y: auto;
  border-radius: 0 0 18px 18px;
}

@media (max-width: 1024px) {
  .buyer-experience .topbar {
    gap: 12px;
  }

  .buyer-experience .desktop-search {
    display: flex;
    flex: 1 1 220px;
    width: auto;
    max-width: none;
  }

  .buyer-experience .mobile-search-button {
    display: none;
  }

  .buyer-experience .theme-toggle-btn,
  .buyer-experience .notifications-button {
    display: grid;
  }
}

@media (max-width: 700px) {
  .buyer-experience .topbar {
    gap: 5px;
    padding-right: 8px;
    padding-left: 8px;
  }

  .buyer-experience .topbar > .brand {
    flex: 0 0 32px;
    width: 32px;
    gap: 0;
  }

  .buyer-experience .topbar > .brand > span:last-child {
    display: none;
  }

  .buyer-experience .desktop-search {
    flex: 1 1 70px;
    min-width: 60px;
    height: 36px;
    padding: 0 8px;
    gap: 5px;
  }

  .buyer-experience .desktop-search > svg {
    width: 15px;
    flex: 0 0 auto;
  }

  .buyer-experience .desktop-search input {
    font-size: 10px;
  }

  .buyer-experience .desktop-search input::placeholder {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .buyer-experience .top-actions {
    flex: 0 0 auto;
    gap: 3px;
  }

  .buyer-experience .top-icon,
  .buyer-experience .profile-trigger,
  .buyer-experience .seller-portal-top-link {
    width: 32px;
    min-width: 32px;
    height: 34px;
    min-height: 34px;
    padding: 0;
    border-radius: 10px;
  }

  .buyer-experience .seller-portal-top-link {
    justify-content: center;
  }

  .buyer-experience .seller-portal-top-link span {
    display: none;
  }

  .buyer-experience .mobile-menu-button {
    display: grid;
  }

  .buyer-experience .profile-trigger .avatar,
  .buyer-experience .profile-trigger .avatar-letter {
    width: 28px !important;
    height: 28px !important;
  }

  .buyer-experience .profile-dropdown {
    top: 64px;
    right: 8px;
  }

  .buyer-experience .mobile-menu {
    right: 8px;
    width: min(320px, calc(100vw - 16px));
    max-height: calc(100dvh - 66px);
  }

  .buyer-offers-heading {
    padding: 18px;
  }
}

@media (max-width: 380px) {
  .buyer-experience .topbar {
    gap: 3px;
  }

  .buyer-experience .top-actions {
    gap: 2px;
  }

  .buyer-experience .top-icon,
  .buyer-experience .profile-trigger,
  .buyer-experience .seller-portal-top-link {
    width: 30px;
    min-width: 30px;
  }

  .buyer-experience .desktop-search {
    min-width: 50px;
    padding: 0 6px;
  }
}

@media (max-width: 420px) {
  .buyer-experience .desktop-search {
    display: none;
  }

  .buyer-experience .mobile-search-button {
    display: grid;
  }
}

@media (min-width: 1024px) and (hover: hover) {
  .buyer-experience.app-shell {
    grid-template-columns: 72px minmax(0, 1fr);
  }

  .buyer-experience .desktop-sidebar {
    position: fixed;
    inset: 0 auto 0 0;
    z-index: 120;
    width: 72px;
    min-height: 0;
    padding: 18px 8px 14px;
    overflow-x: hidden;
    overflow-y: auto;
    transition: width 280ms cubic-bezier(.2, .75, .25, 1), box-shadow 280ms ease;
  }

  .buyer-experience .desktop-sidebar:hover,
  .buyer-experience .desktop-sidebar:has(:focus-visible) {
    width: 276px;
    padding: 24px 16px 16px;
    box-shadow: 16px 0 44px rgba(37, 17, 58, .24);
  }

  .buyer-experience .sidebar-brand {
    justify-content: center;
    margin: 0 0 26px;
    transition: justify-content 280ms ease;
  }

  .buyer-experience .sidebar-brand > span:last-child,
  .buyer-experience .sidebar-section-label {
    opacity: 0;
    visibility: hidden;
    transition: opacity 140ms ease, visibility 0s linear 140ms;
  }

  .buyer-experience .sidebar-navigation .nav-item {
    position: relative;
    justify-content: center;
    gap: 0;
    padding: 0;
  }

  .buyer-experience .sidebar-navigation .nav-item span {
    position: absolute;
    left: 56px;
    width: max-content;
    opacity: 0;
    visibility: hidden;
    transform: translateX(-4px);
    transition: opacity 140ms ease, transform 140ms ease, visibility 0s linear 140ms;
  }

  .buyer-experience .buyer-nav-divider {
    display: none;
  }

  .buyer-experience .desktop-sidebar:hover .sidebar-brand,
  .buyer-experience .desktop-sidebar:has(:focus-visible) .sidebar-brand {
    justify-content: flex-start;
  }

  .buyer-experience .desktop-sidebar:hover .sidebar-brand > span:last-child,
  .buyer-experience .desktop-sidebar:hover .sidebar-section-label,
  .buyer-experience .desktop-sidebar:has(:focus-visible) .sidebar-brand > span:last-child,
  .buyer-experience .desktop-sidebar:has(:focus-visible) .sidebar-section-label {
    opacity: 1;
    visibility: visible;
    transition-delay: 80ms, 0s;
  }

  .buyer-experience .desktop-sidebar:hover .sidebar-navigation .nav-item,
  .buyer-experience .desktop-sidebar:has(:focus-visible) .sidebar-navigation .nav-item {
    justify-content: flex-start;
    gap: 12px;
    padding: 0 12px;
  }

  .buyer-experience .desktop-sidebar:hover .sidebar-navigation .nav-item span,
  .buyer-experience .desktop-sidebar:has(:focus-visible) .sidebar-navigation .nav-item span {
    position: static;
    width: auto;
    opacity: 1;
    visibility: visible;
    transform: none;
    transition-delay: 80ms, 80ms, 0s;
  }

  .buyer-experience .desktop-sidebar:hover .buyer-nav-divider,
  .buyer-experience .desktop-sidebar:has(:focus-visible) .buyer-nav-divider {
    display: block;
  }

  .buyer-experience .topbar {
    left: 72px;
    width: calc(100% - 72px);
  }

  .buyer-experience > .page {
    grid-column: 2;
    grid-row: 2;
    max-width: none;
  }

  .buyer-experience .bottom-nav,
  .buyer-experience .mobile-menu-button {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .buyer-experience .desktop-sidebar,
  .buyer-experience .sidebar-brand,
  .buyer-experience .sidebar-brand > span:last-child,
  .buyer-experience .sidebar-section-label,
  .buyer-experience .sidebar-navigation .nav-item span {
    transition-duration: 0.01ms !important;
  }
}
`;