const path = require('path');
const fs = require('fs');
const config = require('../config/config');
const { ProjectRepo, JobRepo } = require('../services/store');
const { getVideoMetadata, generateThumbnail } = require('../services/ffmpegService');
const { validateResolution, getRecommendedProfiles } = require('../utils/resolutionValidator');
const jobQueueService = require('../services/jobQueueService');

// Round any dimension to the nearest even integer for codec compatibility
const toEvenPixel = (value) => {
  const num = Math.max(2, Math.round(Number(value) || 0));
  return num % 2 === 0 ? num : num + 1;
};

// Compute target width & height preserving aspect ratio for a requested pixel size (e.g. 1700)
const computeTargetResolution = (origWidth, origHeight, targetPixels, requestedWidth, requestedHeight) => {
  const safeOrigW = Math.max(2, Number(origWidth) || 1280);
  const safeOrigH = Math.max(2, Number(origHeight) || 720);
  const aspectRatio = safeOrigW / safeOrigH;

  if (requestedWidth && requestedHeight) {
    return {
      width: toEvenPixel(requestedWidth),
      height: toEvenPixel(requestedHeight),
      targetPixels: Math.max(toEvenPixel(requestedWidth), toEvenPixel(requestedHeight))
    };
  }

  const px = Number(targetPixels);
  if (Number.isFinite(px) && px >= 64) {
    if (safeOrigW >= safeOrigH) {
      const width = toEvenPixel(px);
      const height = toEvenPixel(width / aspectRatio);
      return { width, height, targetPixels: px };
    } else {
      const height = toEvenPixel(px);
      const width = toEvenPixel(height * aspectRatio);
      return { width, height, targetPixels: px };
    }
  }

  return null;
};

/**
- List projects owned by the authenticated user
- GET /api/projects
 */
const getProjects = async (req, res) => {
  try {
    const userId = req.user._id;
    const projects = await ProjectRepo.findByUser(userId);
    const count = projects.length;

    return res.status(200).json({
      success: true,
      count,
      limit: config.MAX_PROJECTS_PER_USER,
      projects
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to retrieve projects: ' + err.message
    });
  }
};

/**
- Create a new project with video upload
- POST /api/projects
 */
const createProject = async (req, res) => {
  let uploadedFilePath = null;
  let thumbnailFilePath = null;

  try {
    const userId = req.user._id;

    // 1. Enforce project limit
    const currentCount = await ProjectRepo.countByUser(userId);
    if (currentCount >= config.MAX_PROJECTS_PER_USER) {
      if (req.file) {
        fs.unlink(req.file.path, () => {});
      }
      return res.status(403).json({
        success: false,
        error: `Project limit reached. Maximum ${config.MAX_PROJECTS_PER_USER} saved projects allowed per workspace. Please delete an existing project before creating a new one.`
      });
    }

    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: 'No video file provided. Please upload an MP4, MOV, or WebM video file.'
      });
    }

    uploadedFilePath = req.file.path;
    const originalFileName = req.file.originalname;
    const storedFileName = req.file.filename;

    // 2. Validate video metadata via FFprobe
    let metadata;
    try {
      metadata = await getVideoMetadata(uploadedFilePath);
    } catch (metaErr) {
      if (fs.existsSync(uploadedFilePath)) fs.unlinkSync(uploadedFilePath);
      return res.status(400).json({
        success: false,
        error: 'Invalid video file or corrupted stream: ' + metaErr.message
      });
    }

    // 3. Enforce maximum duration (30 seconds)
    if (metadata.duration > config.MAX_VIDEO_DURATION_SEC) {
      if (fs.existsSync(uploadedFilePath)) fs.unlinkSync(uploadedFilePath);
      return res.status(400).json({
        success: false,
        error: `Video duration exceeds limit. Maximum allowed duration is ${config.MAX_VIDEO_DURATION_SEC} seconds. Uploaded duration: ${metadata.duration.toFixed(1)}s.`
      });
    }

    // 4. Validate dimensions
    if (!metadata.width || !metadata.height || metadata.width < 64 || metadata.height < 64) {
      if (fs.existsSync(uploadedFilePath)) fs.unlinkSync(uploadedFilePath);
      return res.status(400).json({
        success: false,
        error: `Invalid video dimensions (${metadata.width}x${metadata.height}). Dimensions must be at least 64x64.`
      });
    }

    // 5. Generate Thumbnail
    const thumbnailFileName = `thumb_${path.parse(storedFileName).name}.jpg`;
    thumbnailFilePath = path.join(config.UPLOAD_DIR, thumbnailFileName);
    const thumbTimestamp = Math.min(1.0, Math.max(0.1, metadata.duration / 2));

    try {
      await generateThumbnail(uploadedFilePath, thumbnailFilePath, thumbTimestamp);
    } catch (thumbErr) {
      console.warn('[Project] Failed to generate thumbnail:', thumbErr.message);
    }

    // 6. Project Name
    const rawName = req.body.name || path.parse(originalFileName).name;
    const name = rawName.substring(0, 100);

    // 7. Save to database
    const project = await ProjectRepo.create({
      userId,
      name,
      originalFileName,
      storedFileName,
      filePath: uploadedFilePath,
      thumbnailFileName: fs.existsSync(thumbnailFilePath) ? thumbnailFileName : '',
      mimeType: req.file.mimetype,
      fileSize: req.file.size,
      metadata,
      status: 'READY'
    });

    const recommendedProfiles = getRecommendedProfiles(metadata.width, metadata.height);

    return res.status(201).json({
      success: true,
      message: 'Video uploaded and project initialized successfully.',
      project,
      recommendedProfiles
    });
  } catch (err) {
    if (uploadedFilePath && fs.existsSync(uploadedFilePath)) {
      fs.unlink(uploadedFilePath, () => {});
    }
    return res.status(500).json({
      success: false,
      error: 'Project creation failed: ' + err.message
    });
  }
};

/**
- Get project details
- GET /api/projects/:id
 */
const getProjectById = async (req, res) => {
  try {
    const project = await ProjectRepo.findById(req.params.id, req.user._id);
    if (!project) {
      return res.status(404).json({
        success: false,
        error: 'Project not found or you do not have permission to access it.'
      });
    }

    const recommendedProfiles = getRecommendedProfiles(
      project.metadata?.width || 1280,
      project.metadata?.height || 720
    );

    return res.status(200).json({
      success: true,
      project,
      recommendedProfiles
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to fetch project: ' + err.message
    });
  }
};

/**
- Rename project
- PATCH /api/projects/:id
 */
const updateProject = async (req, res) => {
  try {
    const { name } = req.body;
    if (!name || name.trim() === '') {
      return res.status(400).json({
        success: false,
        error: 'Project name is required.'
      });
    }

    const project = await ProjectRepo.update(
      req.params.id,
      { name: name.trim() },
      req.user._id
    );

    if (!project) {
      return res.status(404).json({
        success: false,
        error: 'Project not found or unauthorized.'
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Project renamed successfully.',
      project
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to update project: ' + err.message
    });
  }
};

/**
- Delete project and associated disk files
- DELETE /api/projects/:id
 */
const deleteProject = async (req, res) => {
  try {
    const project = await ProjectRepo.findById(req.params.id, req.user._id);
    if (!project) {
      return res.status(404).json({
        success: false,
        error: 'Project not found or unauthorized.'
      });
    }

    // Delete stored files
    if (project.filePath && fs.existsSync(project.filePath)) {
      fs.unlink(project.filePath, () => {});
    }
    if (project.thumbnailFileName) {
      const thumbPath = path.join(config.UPLOAD_DIR, project.thumbnailFileName);
      if (fs.existsSync(thumbPath)) fs.unlink(thumbPath, () => {});
    }
    if (project.latestOutput?.filePath && fs.existsSync(project.latestOutput.filePath)) {
      fs.unlink(project.latestOutput.filePath, () => {});
    }

    await ProjectRepo.delete(req.params.id, req.user._id);

    return res.status(200).json({
      success: true,
      message: 'Project and associated assets deleted successfully.'
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to delete project: ' + err.message
    });
  }
};

/**
- Execute Mode 1: Basic Video Enhancement
- POST /api/projects/:id/basic-enhance
 */
const basicEnhance = async (req, res) => {
  try {
    const { brightness, contrast, sharpness, saturation } = req.body;

    const adjustments = {
      brightness: typeof brightness === 'number' ? brightness : 0,
      contrast: typeof contrast === 'number' ? contrast : 1.0,
      sharpness: typeof sharpness === 'number' ? sharpness : 0,
      saturation: typeof saturation === 'number' ? saturation : 1.0
    };

    const job = await jobQueueService.submitBasicEnhancement(
      req.params.id,
      req.user._id,
      adjustments
    );

    return res.status(202).json({
      success: true,
      message: 'Basic video enhancement job queued for asynchronous processing.',
      jobId: job.jobId,
      status: job.status
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to start basic enhancement: ' + err.message
    });
  }
};

/**
- Execute Mode 2: Normal AI Video Super Resolution (supports scale or custom pixel target like 1700)
- POST /api/projects/:id/super-resolution
 */
const superResolution = async (req, res) => {
  try {
    const project = await ProjectRepo.findById(req.params.id, req.user._id);
    if (!project) {
      return res.status(404).json({ success: false, error: 'Project not found' });
    }

    const origW = project.metadata?.width || 1280;
    const origH = project.metadata?.height || 720;

    const rawTargetPixels =
      req.body.targetPixels ?? req.body.resolutionPx ?? req.body.pixels ?? req.body.targetResolution;
    const customResolution = computeTargetResolution(
      origW,
      origH,
      rawTargetPixels,
      req.body.targetWidth,
      req.body.targetHeight
    );

    const scale =
      parseInt(req.body.scale, 10) ||
      (customResolution
        ? Math.max(1, Math.round(customResolution.width / origW))
        : 2);

    const model = req.body.model || 'FlashVSR-Compact-2x';

    // Resolution check when using scale mode; allow custom pixel resolution (e.g. 1700px) when explicitly requested
    const validation = validateResolution(origW, origH, scale, 'NORMAL_SR');

    if (!customResolution && !validation.supported) {
      return res.status(422).json({
        success: false,
        error: validation.reason,
        validation
      });
    }

    const targetDimensions = customResolution || {
      width: toEvenPixel(origW * scale),
      height: toEvenPixel(origH * scale),
      targetPixels: toEvenPixel(Math.max(origW, origH) * scale)
    };

    const result = await jobQueueService.submitNormalSR(
      req.params.id,
      req.user._id,
      {
        scale,
        model,
        targetPixels: targetDimensions.targetPixels,
        targetWidth: targetDimensions.width,
        targetHeight: targetDimensions.height,
        outputResolution: `${targetDimensions.width}x${targetDimensions.height}`,
        validation
      }
    );

    return res.status(202).json({
      success: true,
      awaitingModelIntegration: result.awaitingModelIntegration,
      message: result.message,
      jobId: result.job?.jobId,
      status: result.job?.status,
      targetResolution: targetDimensions,
      job: result.job,
      workerDetails: result.workerDetails
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to initiate super resolution: ' + err.message
    });
  }
};

/**
- Execute Mode 3: Streaming AI Video Super Resolution (FlashVSR baseline)
- POST /api/projects/:id/streaming-super-resolution
 */
const streamingSuperResolution = async (req, res) => {
  try {
    const project = await ProjectRepo.findById(req.params.id, req.user._id);
    if (!project) {
      return res.status(404).json({ success: false, error: 'Project not found' });
    }

    const scale = parseInt(req.body.scale, 10) || 2;
    const chunkSize = parseInt(req.body.chunkSize, 10) || 6;
    const temporalContext = parseInt(req.body.temporalContext, 10) || 3;

    const validation = validateResolution(
      project.metadata.width,
      project.metadata.height,
      scale,
      'STREAMING_SR'
    );

    if (!validation.supported) {
      return res.status(422).json({
        success: false,
        error: validation.reason,
        validation
      });
    }

    const result = await jobQueueService.submitStreamingSR(
      req.params.id,
      req.user._id,
      {
        scale,
        chunkSize,
        temporalContext,
        validation,
        architecture: 'FlashVSR Causal Temporal Attention'
      }
    );

    return res.status(202).json({
      success: true,
      awaitingModelIntegration: result.awaitingModelIntegration,
      message: result.message,
      jobId: result.job?.jobId,
      status: result.job?.status,
      job: result.job,
      workerDetails: result.workerDetails
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to initiate streaming super resolution: ' + err.message
    });
  }
};

module.exports = {
  getProjects,
  createProject,
  getProjectById,
  updateProject,
  deleteProject,
  basicEnhance,
  superResolution,
  streamingSuperResolution
};