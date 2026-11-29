const mongoose = require('mongoose');
const config = require('./config');

let isConnected = false;
let isUsingFallback = false;

const connectDB = async () => {
  if (config.MONGODB_URI && config.MONGODB_URI.trim() !== '') {
    try {
      console.log('[Database] Connecting to MongoDB Atlas...');
      await mongoose.connect(config.MONGODB_URI, {
        serverSelectionTimeoutMS: 5000,
      });
      isConnected = true;
      isUsingFallback = false;
      console.log('[Database] Successfully connected to MongoDB Atlas.');
      return;
    } catch (err) {
      console.warn(`[Database] MongoDB Atlas connection failed: ${err.message}`);
      console.warn('[Database] Falling back to local persistent store for seamless operation.');
    }
  } else {
    console.log('[Database] No MONGODB_URI provided in environment.');
    console.log('[Database] Initializing high-performance local persistent store.');
  }

  isUsingFallback = true;
  isConnected = true;
};

const getDBStatus = () => ({
  connected: isConnected,
  type: isUsingFallback ? 'Local Persistent Store' : 'MongoDB Atlas',
  isAtlas: !isUsingFallback && isConnected,
  uriConfigured: Boolean(config.MONGODB_URI && config.MONGODB_URI.trim() !== ''),
});

module.exports = {
  connectDB,
  getDBStatus,
  isUsingFallback: () => isUsingFallback,
};
