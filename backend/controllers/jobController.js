const path = require('path');
const fs = require('fs');
const { JobRepo, ProjectRepo } = require('../services/store');
const config = require('../config/config');

/**
 * Get job status and progress
 * GET /api/jobs/:jobId
 */
const getJobStatus = async (req, res) => {
  try {
    const { jobId } = req.params;
    const job = await JobRepo.findByJobId(jobId, req.user._id);

    if (!job) {
      return res.status(404).json({
        success: false,
        error: 'Job not found or unauthorized.'
      });
    }

    return res.status(200).json({
      success: true,
      job: {
        jobId: job.jobId,
        projectId: job.projectId,
        mode: job.mode,
        status: job.status,
        progress: job.progress,
        config: job.config,
        outputFileName: job.outputFileName,
        outputMetadata: job.outputMetadata,
        errorMessage: job.errorMessage,
        startedAt: job.startedAt,
        completedAt: job.completedAt,
        createdAt: job.createdAt
      }
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to retrieve job status: ' + err.message
    });
  }
};

/**
 * Download or stream job result video
 * GET /api/jobs/:jobId/result
 */
const getJobResult = async (req, res) => {
  try {
    const { jobId } = req.params;
    const job = await JobRepo.findByJobId(jobId, req.user._id);

    if (!job) {
      return res.status(404).json({
        success: false,
        error: 'Job not found or unauthorized.'
      });
    }

    if (job.status !== 'COMPLETED') {
      return res.status(400).json({
        success: false,
        error: `Job is currently ${job.status}. Result is only available when COMPLETED.`
      });
    }

    if (!job.outputFilePath || !fs.existsSync(job.outputFilePath)) {
      return res.status(404).json({
        success: false,
        error: 'Processed video file could not be found on storage layer.'
      });
    }

    // Stream the file with HTTP 206 support for video scrubbing
    streamVideoFile(req, res, job.outputFilePath);
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to access job result: ' + err.message
    });
  }
};

/**
 * Helper to stream video file with Range support (HTTP 206)
 */
const streamVideoFile = (req, res, filePath) => {
  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = req.headers.range;

  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
    const chunksize = end - start + 1;
    const file = fs.createReadStream(filePath, { start, end });
    const head = {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunksize,
      'Content-Type': 'video/mp4'
    };
    res.writeHead(206, head);
    file.pipe(res);
  } else {
    const head = {
      'Content-Length': fileSize,
      'Content-Type': 'video/mp4'
    };
    res.writeHead(200, head);
    fs.createReadStream(filePath).pipe(res);
  }
};

module.exports = {
  getJobStatus,
  getJobResult,
  streamVideoFile
};
