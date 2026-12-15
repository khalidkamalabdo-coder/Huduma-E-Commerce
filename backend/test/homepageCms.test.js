const assert = require('node:assert/strict');
const test = require('node:test');
const {
  getDefaultHomepageSections,
  getDefaultHomepageHero,
  normalizeHomepageBanners,
  normalizeHomepageHero,
  normalizeHomepageSections,
  resolveHomepageHero,
} = require('../utils/homepageCms');

const banner = (overrides = {}) => ({
  title: 'Find something special',
  description: 'Discover live marketplace listings.',
  imageUrl: '/uploads/171234-banner.webp',
  buttonLabel: 'Explore listings',
  destination: '#public-catalog',
  visible: true,
  displayOrder: 10,
  ...overrides,
});

test('validates uploaded banner paths and safe CTA destinations', () => {
  assert.equal(normalizeHomepageBanners([banner()]).value.length, 1);
  assert.match(normalizeHomepageBanners([banner({ destination: 'javascript:alert(1)' })]).error, /banner/i);
  assert.match(normalizeHomepageBanners([banner({ destination: '//outside.example/path' })]).error, /banner/i);
  assert.match(normalizeHomepageBanners([banner({ imageUrl: 'https://outside.example/banner.webp' })]).error, /banner/i);
  assert.match(normalizeHomepageBanners([banner({ imageUrl: '/uploads/%2e%2e%2fother.webp' })]).error, /banner/i);
});

test('rejects malformed, oversized, and duplicate homepage banner configurations', () => {
  assert.match(normalizeHomepageBanners({}).error, /banners/i);
  assert.match(normalizeHomepageBanners(Array.from({ length: 9 }, () => banner())).error, /8/i);
  assert.match(normalizeHomepageBanners([banner({ visible: 'true' })]).error, /banner/i);
  const duplicateId = '507f1f77bcf86cd799439011';
  assert.match(normalizeHomepageBanners([
    banner({ _id: duplicateId }),
    banner({ _id: duplicateId }),
  ]).error, /unique/i);
});

test('validates every supported section and returns its display order', () => {
  const sections = getDefaultHomepageSections().reverse();
  const result = normalizeHomepageSections(sections);
  assert.equal(result.error, undefined);
  assert.deepEqual(result.value.map((section) => section.displayOrder), [...result.value.map((section) => section.displayOrder)].sort((a, b) => a - b));
  assert.match(normalizeHomepageSections(sections.slice(1)).error, /every supported/i);
  assert.match(normalizeHomepageSections([
    ...sections.slice(1),
    { ...sections[0], key: 'popular-products' },
  ]).error, /unknown|duplicated/i);
  assert.match(normalizeHomepageSections(sections.map((section, index) => (
    index === 0 ? { ...section, visible: 1 } : section
  ))).error, /visibility/i);
});

test('validates hero mode configuration and preserves legacy banner fallback', () => {
  const automatic = normalizeHomepageHero(getDefaultHomepageHero());
  assert.equal(automatic.error, undefined);
  assert.equal(automatic.value.mode, 'automatic');

  const productHero = normalizeHomepageHero({
    ...getDefaultHomepageHero(),
    mode: 'product',
    productId: '507f1f77bcf86cd799439011',
  });
  assert.equal(productHero.value.productId, '507f1f77bcf86cd799439011');
  assert.match(normalizeHomepageHero({
    ...getDefaultHomepageHero(),
    mode: 'product',
    productId: 'not-an-id',
  }).error, /product/i);
  assert.match(normalizeHomepageHero({
    ...getDefaultHomepageHero(),
    mode: 'custom',
    imageUrl: 'https://outside.example/banner.webp',
  }).error, /image/i);
  const disabledWithoutSelection = normalizeHomepageHero({
    ...getDefaultHomepageHero(),
    mode: 'product',
    enabled: false,
    productId: null,
  });
  assert.equal(disabledWithoutSelection.error, undefined);
  assert.equal(disabledWithoutSelection.value.productId, null);

  const legacy = resolveHomepageHero({
    homeBanners: [
      banner({ title: 'Hidden', visible: false, displayOrder: 1 }),
      banner({ title: 'Visible legacy hero', displayOrder: 20 }),
    ],
  });
  assert.equal(legacy.mode, 'custom');
  assert.equal(legacy.title, 'Visible legacy hero');
  assert.equal(resolveHomepageHero({ homeHero: getDefaultHomepageHero() }).mode, 'automatic');
});
