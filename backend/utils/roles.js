const legacyRoles = {
    instructor: 'buyer',
    student: 'seller',
    tutor: 'seller'
};

module.exports = (role) => legacyRoles[role] || role;
