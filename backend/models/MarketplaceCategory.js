const mongoose = require('mongoose');

const marketplaceCategorySchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true, maxlength: 80, unique: true },
    image: { type: String, trim: true, maxlength: 2048, default: '' },
    visible: { type: Boolean, default: true },
}, { timestamps: true });

module.exports = mongoose.model('MarketplaceCategory', marketplaceCategorySchema);
