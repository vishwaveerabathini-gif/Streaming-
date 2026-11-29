const express = require('express');
const router = express.Router();
const fs = require('fs');
const { getDBStatus } = require('../config/db');
const aiWorkerClient = require('../services/aiWorkerClient');
const config = require('../config/config');

router.get('/health', async (req, res) => {
  const dbStatus = getDBStatus();
  const workerStatus = await aiWorkerClient.checkHealth();

  const uploadsOk = fs.existsSync(config.UPLOAD_DIR);
  const outputsOk = fs.existsSync(config.OUTPUT_DIR);

  return res.status(200).json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    storage: {
      uploadDirectory: config.UPLOAD_DIR,
      outputDirectory: config.OUTPUT_DIR,
      ready: uploadsOk && outputsOk
    },
    database: dbStatus,
    aiWorker: {
      configured: aiWorkerClient.isConfigured(),
      workerUrl: aiWorkerClient.getWorkerUrl(),
      health: workerStatus
    },
    limits: {
      maxProjectsPerUser: config.MAX_PROJECTS_PER_USER,
      maxDurationSec: config.MAX_VIDEO_DURATION_SEC,
      maxFileSizeMb: config.MAX_FILE_SIZE_BYTES / (1024 * 1024)
    }
  });
});

module.exports = router;
