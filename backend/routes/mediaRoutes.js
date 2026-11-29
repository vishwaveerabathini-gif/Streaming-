const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const config = require('../config/config');
const { streamVideoFile } = require('../controllers/jobController');

// Stream original video from uploads directory
router.get('/video/:filename', (req, res) => {
  const filename = path.basename(req.params.filename);
  const filePath = path.join(config.UPLOAD_DIR, filename);

  if (!fs.existsSync(filePath)) {
    return res.status(404).send('Video file not found');
  }

  streamVideoFile(req, res, filePath);
});

// Stream output video from outputs directory
router.get('/output/:filename', (req, res) => {
  const filename = path.basename(req.params.filename);
  const filePath = path.join(config.OUTPUT_DIR, filename);

  if (!fs.existsSync(filePath)) {
    return res.status(404).send('Processed video file not found');
  }

  streamVideoFile(req, res, filePath);
});

// Serve thumbnail image
router.get('/thumbnail/:filename', (req, res) => {
  const filename = path.basename(req.params.filename);
  const filePath = path.join(config.UPLOAD_DIR, filename);

  if (!fs.existsSync(filePath)) {
    return res.status(404).send('Thumbnail not found');
  }

  res.setHeader('Content-Type', 'image/jpeg');
  fs.createReadStream(filePath).pipe(res);
});

module.exports = router;
