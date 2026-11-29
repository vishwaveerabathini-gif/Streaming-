const path = require('path');
const dotenv = require('dotenv');

dotenv.config();

module.exports = {
  PORT: process.env.PORT || 5000,
  NODE_ENV: process.env.NODE_ENV || 'development',
  MONGODB_URI: process.env.MONGODB_URI || '',
  JWT_SECRET: process.env.JWT_SECRET || 'superresolution_jwt_secret_change_in_production_key_9281',
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
  
  // Storage paths
  UPLOAD_DIR: path.resolve(__dirname, '../../uploads'),
  OUTPUT_DIR: path.resolve(__dirname, '../../outputs'),
  
  // Platform limits
  MAX_PROJECTS_PER_USER: 10,
  MAX_VIDEO_DURATION_SEC: 30,
  MAX_FILE_SIZE_BYTES: 100 * 1024 * 1024, // 100MB
  ALLOWED_EXTENSIONS: ['.mp4', '.mov', '.webm'],
  ALLOWED_MIME_TYPES: ['video/mp4', 'video/quicktime', 'video/webm'],

  // AI Worker configuration
  AI_WORKER_URL: process.env.AI_WORKER_URL || '', // e.g. http://127.0.0.1:8000 or Colab ngrok URL
  AI_WORKER_TIMEOUT_MS: parseInt(process.env.AI_WORKER_TIMEOUT_MS, 10) || 120000, // 2 mins
};
