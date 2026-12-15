const mongoose = require('mongoose');
const { HOMEPAGE_SECTION_DEFAULTS, getDefaultHomepageSections } = require('../utils/homepageCms');

const homepageBannerSchema = new mongoose.Schema({
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, trim: true, maxlength: 1000, default: '' },
    imageUrl: { type: String, required: true, trim: true, maxlength: 2048 },
    buttonLabel: { type: String, required: true, trim: true, maxlength: 40 },
    destination: { type: String, required: true, trim: true, maxlength: 2048 },
    visible: { type: Boolean, default: true },
    displayOrder: { type: Number, min: 0, max: 1000, required: true },
});

const homepageSectionSchema = new mongoose.Schema({
    key: { type: String, enum: HOMEPAGE_SECTION_DEFAULTS.map(({ key }) => key), required: true },
    title: { type: String, required: true, trim: true, maxlength: 100 },
    visible: { type: Boolean, default: true },
    displayOrder: { type: Number, min: 0, max: 1000, required: true },
}, { _id: false });

const homepageHeroSchema = new mongoose.Schema({
    mode: { type: String, enum: ['automatic', 'product', 'custom'], required: true },
    enabled: { type: Boolean, required: true, default: true },
    title: { type: String, trim: true, maxlength: 160, default: '' },
    subtitle: { type: String, trim: true, maxlength: 1000, default: '' },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null },
    imageUrl: { type: String, trim: true, maxlength: 2048, default: '' },
    buttonLabel: { type: String, trim: true, maxlength: 40, default: 'Shop now' },
    destination: { type: String, trim: true, maxlength: 2048, default: '#public-catalog' },
}, { _id: false });

const marketplaceSettingsSchema = new mongoose.Schema({
    key: { type: String, required: true, unique: true, default: 'marketplace' },
    marketplaceName: { type: String, trim: true, maxlength: 100, default: 'Huduma Quantum Market' },
    currency: { type: String, enum: ['KES'], default: 'KES' },
    taxRate: { type: Number, min: 0, max: 100, default: 0 },
    shippingFee: { type: Number, min: 0, default: 0 },
    announcement: { type: String, trim: true, maxlength: 500, default: '' },
    homeBannerTitle: { type: String, trim: true, maxlength: 160, default: '' },
    homeBannerDescription: { type: String, trim: true, maxlength: 1000, default: '' },
    homeHero: { type: homepageHeroSchema, default: null },
    homeBanners: { type: [homepageBannerSchema], default: [] },
    homeSections: { type: [homepageSectionSchema], default: getDefaultHomepageSections },
    logoUrl: { type: String, trim: true, maxlength: 2048, default: '' },
    maintenanceMode: { type: Boolean, default: false },
    marketplaceAvailable: { type: Boolean, default: true },
    commissionRate: { type: Number, min: 0, max: 100, default: 5 },
    commissionBasis: { type: String, enum: ['sale', 'sale_excluding_discount'], default: 'sale_excluding_discount' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },
}, { timestamps: true });

module.exports = mongoose.model('MarketplaceSettings', marketplaceSettingsSchema);
