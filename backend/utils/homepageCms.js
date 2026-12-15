const mongoose = require('mongoose');
const path = require('path');

const HOMEPAGE_SECTION_DEFAULTS = [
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

const HOMEPAGE_SECTION_KEYS = new Set(HOMEPAGE_SECTION_DEFAULTS.map(({ key }) => key));
const SUPPORTED_IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp']);
const HOMEPAGE_HERO_MODES = new Set(['automatic', 'product', 'custom']);

const getDefaultHomepageHero = () => ({
  mode: 'automatic',
  enabled: true,
  title: '',
  subtitle: '',
  productId: null,
  imageUrl: '',
  buttonLabel: 'Shop now',
  destination: '#public-catalog',
});

const getDefaultHomepageSections = () => HOMEPAGE_SECTION_DEFAULTS.map((section) => ({ ...section }));

const isSafeDestination = (value) => {
  if (typeof value !== 'string' || !value || /[\u0000-\u001f\\]/.test(value)) return false;
  if (value.startsWith('/') && !value.startsWith('//')) return true;
  if (/^#[A-Za-z0-9][A-Za-z0-9_-]*$/.test(value)) return true;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
};

const isSafeHomepageImage = (value) => {
  if (typeof value !== 'string') return false;
  const match = value.match(/^\/uploads\/([^/?#]+)$/);
  if (!match) return false;
  try {
    const filename = decodeURIComponent(match[1]);
    return filename !== '.' &&
      filename !== '..' &&
      !filename.includes('/') &&
      !filename.includes('\\') &&
      SUPPORTED_IMAGE_EXTENSIONS.has(path.extname(filename).toLowerCase());
  } catch {
    return false;
  }
};

const normalizeHomepageBanners = (value) => {
  if (!Array.isArray(value) || value.length > 8) {
    return { error: 'Provide no more than 8 homepage banners.' };
  }
  const banners = [];
  const bannerIds = new Set();
  for (const banner of value) {
    if (!banner || typeof banner !== 'object' || Array.isArray(banner)) {
      return { error: 'Each homepage banner must be an object.' };
    }
    const title = typeof banner.title === 'string' ? banner.title.trim() : '';
    const description = typeof banner.description === 'string' ? banner.description.trim() : '';
    const imageUrl = typeof banner.imageUrl === 'string' ? banner.imageUrl.trim() : '';
    const buttonLabel = typeof banner.buttonLabel === 'string' ? banner.buttonLabel.trim() : '';
    const destination = typeof banner.destination === 'string' ? banner.destination.trim() : '';
    if (!title || title.length > 160 || description.length > 1000 ||
      !isSafeHomepageImage(imageUrl) || !buttonLabel || buttonLabel.length > 40 ||
      !isSafeDestination(destination) || typeof banner.visible !== 'boolean' ||
      !Number.isInteger(banner.displayOrder) || banner.displayOrder < 0 || banner.displayOrder > 1000) {
      return { error: 'Check the banner image, text, CTA, visibility, and display order.' };
    }
    const normalized = {
      title,
      description,
      imageUrl,
      buttonLabel,
      destination,
      visible: banner.visible,
      displayOrder: banner.displayOrder,
    };
    if (banner._id !== undefined) {
      if (!mongoose.isValidObjectId(banner._id)) {
        return { error: 'A homepage banner ID is invalid.' };
      }
      normalized._id = String(banner._id);
      if (bannerIds.has(normalized._id)) return { error: 'Homepage banner IDs must be unique.' };
      bannerIds.add(normalized._id);
    }
    banners.push(normalized);
  }
  return { value: banners };
};

const normalizeHomepageSections = (value) => {
  if (!Array.isArray(value) || value.length !== HOMEPAGE_SECTION_DEFAULTS.length) {
    return { error: 'Provide settings for every supported homepage section.' };
  }
  const sections = [];
  const sectionKeys = new Set();
  for (const section of value) {
    if (!section || typeof section !== 'object' || Array.isArray(section) ||
      !HOMEPAGE_SECTION_KEYS.has(section.key) || sectionKeys.has(section.key)) {
      return { error: 'A homepage section is unknown or duplicated.' };
    }
    const title = typeof section.title === 'string' ? section.title.trim() : '';
    if (!title || title.length > 100 || typeof section.visible !== 'boolean' ||
      !Number.isInteger(section.displayOrder) || section.displayOrder < 0 || section.displayOrder > 1000) {
      return { error: 'Check each homepage section title, visibility, and display order.' };
    }
    sectionKeys.add(section.key);
    sections.push({
      key: section.key,
      title,
      visible: section.visible,
      displayOrder: section.displayOrder,
    });
  }
  return { value: sections.sort((left, right) => left.displayOrder - right.displayOrder) };
};

const normalizeHomepageHero = (value) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { error: 'Provide valid homepage hero settings.' };
  }
  const mode = value.mode;
  const enabled = value.enabled;
  const title = typeof value.title === 'string' ? value.title.trim() : '';
  const subtitle = typeof value.subtitle === 'string' ? value.subtitle.trim() : '';
  const productId = value.productId == null || value.productId === '' ? null : String(value.productId);
  const imageUrl = typeof value.imageUrl === 'string' ? value.imageUrl.trim() : '';
  const buttonLabel = typeof value.buttonLabel === 'string' ? value.buttonLabel.trim() : '';
  const destination = typeof value.destination === 'string' ? value.destination.trim() : '';

  if (!HOMEPAGE_HERO_MODES.has(mode) || typeof enabled !== 'boolean' ||
    title.length > 160 || subtitle.length > 1000 ||
    !buttonLabel || buttonLabel.length > 40 ||
    !isSafeDestination(destination) ||
    (imageUrl && !isSafeHomepageImage(imageUrl)) ||
    (mode === 'product' && enabled && !mongoose.isValidObjectId(productId)) ||
    (mode === 'custom' && enabled && !isSafeHomepageImage(imageUrl))) {
    return { error: 'Check the homepage hero mode, product, image, text, and action.' };
  }

  return {
    value: {
      mode,
      enabled,
      title,
      subtitle,
      productId: mode === 'product' && mongoose.isValidObjectId(productId) ? productId : null,
      imageUrl,
      buttonLabel,
      destination,
    },
  };
};

const resolveHomepageHero = (settings) => {
  if (settings?.homeHero) {
    const storedHero = normalizeHomepageHero(settings.homeHero);
    if (!storedHero.error) return storedHero.value;
  }

  const legacyBanner = (Array.isArray(settings?.homeBanners) ? settings.homeBanners : [])
    .filter((banner) => banner?.visible === true)
    .sort((left, right) => left.displayOrder - right.displayOrder)[0];
  if (legacyBanner) {
    const legacyHero = normalizeHomepageHero({
      ...getDefaultHomepageHero(),
      mode: 'custom',
      title: legacyBanner.title,
      subtitle: legacyBanner.description || '',
      imageUrl: legacyBanner.imageUrl,
      buttonLabel: legacyBanner.buttonLabel,
      destination: legacyBanner.destination,
    });
    if (!legacyHero.error) return legacyHero.value;
  }

  return getDefaultHomepageHero();
};

module.exports = {
  HOMEPAGE_SECTION_DEFAULTS,
  getDefaultHomepageSections,
  getDefaultHomepageHero,
  normalizeHomepageHero,
  resolveHomepageHero,
  normalizeHomepageBanners,
  normalizeHomepageSections,
};
