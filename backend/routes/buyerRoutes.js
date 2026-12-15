const express = require('express');
const buyerController = require('../controllers/buyerController');
const requireBuyer = require('../middleware/buyerMiddleware');

module.exports = ({ authenticateUser }) => {
    const router = express.Router();

    router.get('/account', authenticateUser, requireBuyer, buyerController.getAccount);
    router.patch('/account', authenticateUser, requireBuyer, buyerController.updateAccount);
    router.get('/trending', authenticateUser, requireBuyer, buyerController.getTrendingProducts);
    router.get('/wishlist', authenticateUser, requireBuyer, buyerController.getWishlist);
    router.post('/wishlist', authenticateUser, requireBuyer, buyerController.addWishlistItem);
    router.delete('/wishlist/:productId', authenticateUser, requireBuyer, buyerController.removeWishlistItem);
    router.get('/addresses', authenticateUser, requireBuyer, buyerController.getAddresses);
    router.post('/addresses', authenticateUser, requireBuyer, buyerController.createAddress);
    router.patch('/addresses/:addressId', authenticateUser, requireBuyer, buyerController.updateAddress);
    router.delete('/addresses/:addressId', authenticateUser, requireBuyer, buyerController.removeAddress);

    return router;
};
