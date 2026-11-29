const jwt = require('jsonwebtoken');
const config = require('../config/config');
const { UserRepo } = require('../services/store');

const authenticate = async (req, res, next) => {
  try {
    let token = null;

    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
      token = req.headers.authorization.split(' ')[1];
    } else if (req.query && req.query.token) {
      // Allow token in query params for streaming media tags (<video src="...token=...">)
      token = req.query.token;
    }

    if (!token) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required. No token provided.'
      });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, config.JWT_SECRET);
    } catch (err) {
      return res.status(401).json({
        success: false,
        error: 'Invalid or expired session token. Please log in again.'
      });
    }

    const user = await UserRepo.findById(decoded.id);
    if (!user) {
      return res.status(401).json({
        success: false,
        error: 'User belonging to this token no longer exists.'
      });
    }

    req.user = user;
    next();
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Authentication server error: ' + err.message
    });
  }
};

module.exports = authenticate;
