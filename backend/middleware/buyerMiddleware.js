const SellerApplication = require('../models/SellerApplication');

module.exports = (req, res, next) => {
    if (req.user?.role === 'buyer') {
        return next();
    }

    if (req.user?.role !== 'seller') {
        return res.status(403).json({ message: 'This feature is available to buyer accounts only.' });
    }

    SellerApplication.findOne({ applicant: req.user._id, status: 'approved' })
        .select('_id')
        .lean()
        .then((application) => {
            if (!application) {
                return res.status(403).json({ message: 'This feature is available to approved sellers and buyers only.' });
            }
            return next();
        })
        .catch((error) => {
            console.error('Error verifying buyer access for seller:', error);
            return res.status(500).json({ message: 'Unable to verify marketplace account access.' });
        });
};
