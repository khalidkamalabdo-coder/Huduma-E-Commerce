const authCookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
    path: '/',
};

exports.setAuthCookie = (res, token) => {
    res.cookie('auth_token', token, authCookieOptions);
};

exports.clearAuthCookie = (res) => {
    res.clearCookie('auth_token', authCookieOptions);
};
