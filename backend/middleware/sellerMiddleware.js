const SellerApplication = require('../models/SellerApplication');
const { isSuperAdmin } = require('../utils/superAdmin');

module.exports = async (req, res, next) => {
    if (isSuperAdmin(req.user, req.authProvider)) return next();
    if (req.user?.role !== 'seller') {
        return res.status(403).json({ message: 'Approved seller access is required.' });
    }
    try {
        const application = await SellerApplication.findOne({
            applicant: req.user._id,
            status: 'approved',
        }).select('_id').lean();
        if (!application) {
            return res.status(403).json({ message: 'Your seller application must be approved before listing or managing products.' });
        }
        return next();
    } catch (error) {
        console.error('Error verifying approved seller:', error);
        return res.status(500).json({ message: 'Unable to verify seller approval.' });
    }
};
