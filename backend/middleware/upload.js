const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const config = require('../config/config');

// Ensure upload directory exists
if (!fs.existsSync(config.UPLOAD_DIR)) {
  fs.mkdirSync(config.UPLOAD_DIR, { recursive: true });
}

// Ensure output directory exists
if (!fs.existsSync(config.OUTPUT_DIR)) {
  fs.mkdirSync(config.OUTPUT_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, config.UPLOAD_DIR);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const uniqueName = `video_${Date.now()}_${uuidv4().substring(0, 8)}${ext}`;
    cb(null, uniqueName);
  }
});

const fileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  const mime = file.mimetype.toLowerCase();

  const isExtAllowed = config.ALLOWED_EXTENSIONS.includes(ext);
  const isMimeAllowed = config.ALLOWED_MIME_TYPES.includes(mime) || mime.startsWith('video/');

  if (isExtAllowed && isMimeAllowed) {
    cb(null, true);
  } else {
    cb(new Error(`Invalid file type. Supported formats are MP4, MOV, and WebM. Received: ${ext} (${mime})`), false);
  }
};

const upload = multer({
  storage,
  limits: {
    fileSize: config.MAX_FILE_SIZE_BYTES // 100MB
  },
  fileFilter
});

module.exports = upload;
