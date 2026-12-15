const mongoose = require('mongoose');

const oauthLoginGrantSchema = new mongoose.Schema({
    codeHash: {
        type: String,
        required: true,
        unique: true,
    },
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Staff',
        required: true,
    },
    provider: {
        type: String,
        required: true,
    },
    browserSessionHash: {
        type: String,
        required: true,
    },
    expiresAt: {
        type: Date,
        required: true,
        index: { expires: 0 },
    },
}, { timestamps: true });

module.exports = mongoose.model('OAuthLoginGrant', oauthLoginGrantSchema);
