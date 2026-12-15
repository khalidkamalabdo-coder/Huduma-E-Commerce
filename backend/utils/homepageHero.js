const Staff = require('../models/Staff');
const SellerApplication = require('../models/SellerApplication');

const getEligibleHomepageProductFilter = async () => {
  const [approvedApplications, activeAdmins] = await Promise.all([
    SellerApplication.find({ status: 'approved' })
      .populate({
        path: 'applicant',
        match: { role: 'seller', isActive: { $ne: false } },
        select: '_id',
      })
      .select('applicant')
      .lean(),
    Staff.find({ role: 'admin', isActive: { $ne: false } }).distinct('_id'),
  ]);
  const sellerIds = approvedApplications
    .map((application) => application.applicant?._id)
    .filter(Boolean);

  return {
    isActive: { $ne: false },
    publicationStatus: { $in: ['published', null] },
    visibility: { $in: ['public', null] },
    seller: { $in: [...sellerIds, ...activeAdmins] },
    $or: [
      { stock: { $gt: 0 } },
      { variants: { $elemMatch: { stock: { $gt: 0 } } } },
    ],
  };
};

module.exports = { getEligibleHomepageProductFilter };
