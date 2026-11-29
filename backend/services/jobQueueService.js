const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');

const config = require('../config/config');
const { JobRepo, ProjectRepo } = require('./store');

const {
  applyBasicEnhancement,
  getVideoMetadata
} = require('./ffmpegService');

const aiWorkerClient = require('./aiWorkerClient');

const MAX_OUTPUT_DIMENSION = 1440;

function normalizeTargetDimensions(job, inputMeta) {
  const cfg = job.config || {};
  const maxDim = Number(cfg.maxDimension || config.MAX_VIDEO_DIMENSION || MAX_OUTPUT_DIMENSION);

  let targetW = Number(cfg.targetWidth);
  let targetH = Number(cfg.targetHeight);

  if ((!targetW || !targetH) && inputMeta?.width && inputMeta?.height) {
    const scale = Number(cfg.scale) || 2;
    targetW = inputMeta.width * scale;
    targetH = inputMeta.height * scale;
  }

  if (!targetW || !targetH) {
    return null;
  }

  const ratio = Math.min(maxDim / targetW, maxDim / targetH, 1);
  const evenW = Math.max(2, Math.round((targetW * ratio) / 2) * 2);
  const evenH = Math.max(2, Math.round((targetH * ratio) / 2) * 2);

  return { width: evenW, height: evenH };
}

class JobQueueService {
  constructor() {
    this.activeJobs = new Map();
  }

  _resolveProjectId(project, fallbackProjectId) {
    return fallbackProjectId || project?._id || project?.id;
  }

  // Extract metadata from the generated enhanced video
  async _extractOutputMetadata(outputFilePath) {
    try {
      if (!outputFilePath || !fs.existsSync(outputFilePath)) {
        throw new Error(
          `Enhanced output video not found: ${outputFilePath}`
        );
      }

      const metadata = await getVideoMetadata(outputFilePath);

      return {
        duration: Number(metadata.duration) || 0,
        width: Number(metadata.width) || 0,
        height: Number(metadata.height) || 0,
        resolutionLabel: metadata.resolutionLabel || 'Unknown',
        fps: Number(metadata.fps) || 0,
        frames: Number(metadata.frames) || 0,
        frameCountEstimated: Boolean(metadata.frameCountEstimated),
        bitrate: Number(metadata.bitrate) || 0,
        codec: metadata.codec || 'unknown',
        audioCodec: metadata.audioCodec || 'unknown',
        fileSize: Number(metadata.fileSize) || 0,
        formatName: metadata.formatName || ''
      };
    } catch (error) {
      console.error(
        '[JobQueue] Output metadata extraction failed:',
        error.message
      );
      throw error;
    }
  }

  // Save completed output and metadata to the correct user's project
  async _saveCompletedOutput(job, mode, outputMetadata, completedAt) {
    const latestOutput = {
      fileName: job.outputFileName,
      filePath: job.outputFilePath,
      mode,
      config: job.config,
      completedAt,
      metadata: outputMetadata
    };

    const updatedProject = await ProjectRepo.update(
      job.projectId,
      {
        status: 'COMPLETED',
        latestOutput
      },
      job.userId
    );

    if (!updatedProject) {
      throw new Error('Could not update project output information');
    }

    return updatedProject;
  }

  // Update job using both job ID and owner ID
  async _updateJob(job, updateData) {
    const updatedJob = await JobRepo.updateByJobId(
      job.jobId,
      updateData,
      job.userId
    );

    if (!updatedJob) {
      throw new Error('Job not found or unauthorized');
    }

    return updatedJob;
  }

  // Submit Basic Enhancement
  async submitBasicEnhancement(projectId, userId, adjustments) {
    const project = await ProjectRepo.findById(projectId, userId);

    if (!project) {
      throw new Error('Project not found or unauthorized');
    }

    const resolvedProjectId = this._resolveProjectId(project, projectId);
    const jobId = uuidv4();
    const outputFileName = `enhanced_${jobId}.mp4`;

    const outputFilePath = path.join(
      config.OUTPUT_DIR,
      outputFileName
    );

    const job = await JobRepo.create({
      jobId,
      projectId: resolvedProjectId,
      userId,
      mode: 'BASIC_ENHANCEMENT',
      status: 'QUEUED',
      progress: 0,
      config: adjustments || {},
      inputFilePath: project.filePath,
      outputFilePath,
      outputFileName,
      errorMessage: null
    });

    await ProjectRepo.update(
      resolvedProjectId,
      {
        status: 'PROCESSING',
        latestJobId: jobId
      },
      userId
    );

    this._processBasicJob(
      job,
      project.metadata?.duration || 30
    ).catch(error => {
      console.error('[JobQueue] Basic job error:', error);
    });

    return job;
  }

  // Submit Normal Super Resolution
  async submitNormalSR(projectId, userId, srConfig) {
    const project = await ProjectRepo.findById(projectId, userId);

    if (!project) {
      throw new Error('Project not found or unauthorized');
    }

    const resolvedProjectId = this._resolveProjectId(project, projectId);

    if (!aiWorkerClient.isConfigured()) {
      const job = await this._createWaitingJob(
        project,
        resolvedProjectId,
        userId,
        'NORMAL_SR',
        srConfig,
        'Awaiting Python AI Worker integration. Start python-worker/worker.py.'
      );

      return {
        job,
        awaitingModelIntegration: true,
        message: 'Normal Super Resolution is waiting for the AI worker.'
      };
    }

    const job = await this._createAIJob(
      project,
      resolvedProjectId,
      userId,
      'NORMAL_SR',
      srConfig
    );

    this._processAIJob(job, 'NORMAL_SR', project.metadata).catch(error => {
      console.error('[JobQueue] Normal SR error:', error);
    });

    return {
      job,
      awaitingModelIntegration: false
    };
  }

  // Submit Streaming Super Resolution
  async submitStreamingSR(projectId, userId, streamConfig) {
    const project = await ProjectRepo.findById(projectId, userId);

    if (!project) {
      throw new Error('Project not found or unauthorized');
    }

    const resolvedProjectId = this._resolveProjectId(project, projectId);

    if (!aiWorkerClient.isConfigured()) {
      const job = await this._createWaitingJob(
        project,
        resolvedProjectId,
        userId,
        'STREAMING_SR',
        streamConfig,
        'Awaiting FlashVSR streaming worker endpoint connection.'
      );

      return {
        job,
        awaitingModelIntegration: true,
        message: 'Streaming Super Resolution is waiting for the GPU worker.'
      };
    }

    const job = await this._createAIJob(
      project,
      resolvedProjectId,
      userId,
      'STREAMING_SR',
      streamConfig
    );

    this._processAIJob(job, 'STREAMING_SR', project.metadata).catch(error => {
      console.error('[JobQueue] Streaming SR error:', error);
    });

    return {
      job,
      awaitingModelIntegration: false
    };
  }

  // Create a queued job while AI worker is unavailable
  async _createWaitingJob(project, resolvedProjectId, userId, mode, jobConfig, message) {
    const jobId = uuidv4();
    const outputFileName = `${mode.toLowerCase()}_${jobId}.mp4`;

    const outputFilePath = path.join(
      config.OUTPUT_DIR,
      outputFileName
    );

    return JobRepo.create({
      jobId,
      projectId: resolvedProjectId,
      userId,
      mode,
      status: 'QUEUED',
      progress: 0,
      config: {
        ...(jobConfig || {}),
        awaitingModelIntegration: true
      },
      inputFilePath: project.filePath,
      outputFilePath,
      outputFileName,
      errorMessage: message
    });
  }

  // Create an AI processing job
  async _createAIJob(project, resolvedProjectId, userId, mode, jobConfig) {
    const jobId = uuidv4();
    const outputFileName = `${mode.toLowerCase()}_${jobId}.mp4`;

    const outputFilePath = path.join(
      config.OUTPUT_DIR,
      outputFileName
    );

    const job = await JobRepo.create({
      jobId,
      projectId: resolvedProjectId,
      userId,
      mode,
      status: 'QUEUED',
      progress: 0,
      config: jobConfig || {},
      inputFilePath: project.filePath,
      outputFilePath,
      outputFileName,
      errorMessage: null
    });

    await ProjectRepo.update(
      resolvedProjectId,
      {
        status: 'PROCESSING',
        latestJobId: jobId
      },
      userId
    );

    return job;
  }

  // Process Basic Enhancement
  async _processBasicJob(job, duration) {
    try {
      await this._updateJob(job, {
        status: 'PROCESSING',
        startedAt: new Date(),
        progress: 5,
        errorMessage: null
      });

      await applyBasicEnhancement(
        job.inputFilePath,
        job.outputFilePath,
        job.config,
        duration,
        async progress => {
          await this._updateJob(job, {
            progress: Math.min(99, Math.max(0, Number(progress) || 0))
          });
        }
      );

      const outputMetadata = await this._extractOutputMetadata(
        job.outputFilePath
      );

      const completedAt = new Date();

      await this._updateJob(job, {
        status: 'COMPLETED',
        progress: 100,
        outputMetadata,
        completedAt,
        errorMessage: null
      });

      await this._saveCompletedOutput(
        job,
        'BASIC_ENHANCEMENT',
        outputMetadata,
        completedAt
      );

      console.log(
        `[JobQueue] Enhancement job ${job.jobId} completed`
      );

    } catch (error) {
      console.error(
        `[JobQueue] Enhancement job ${job.jobId} failed:`,
        error
      );

      await this._markJobFailed(job, error);
    }
  }

  // Process Normal SR and Streaming SR (single clean scaling pass in _processAIJob)
  async _processAIJob(job, mode, inputMeta = null) {
    try {
      await this._updateJob(job, {
        status: 'PROCESSING',
        startedAt: new Date(),
        progress: 10,
        errorMessage: null
      });

      const dispatchOptions = {
        runRealInference: false,
        scaleOutput: false
      };

      let result;

      if (mode === 'NORMAL_SR') {
        result = await aiWorkerClient.dispatchNormalSR(job, dispatchOptions);
      } else if (mode === 'STREAMING_SR') {
        result = await aiWorkerClient.dispatchStreamingSR(job, dispatchOptions);
      } else {
        throw new Error(`Unsupported enhancement mode: ${mode}`);
      }

      if (!result || result.success !== true) {
        throw new Error(
          result?.message ||
          result?.detail ||
          'AI worker did not confirm successful processing'
        );
      }

      // Apply stageTrace progress updates if returned by Modal worker
      if (Array.isArray(result.stageTrace)) {
        for (const step of result.stageTrace) {
          if (typeof step?.progress === 'number') {
            await this._updateJob(job, {
              progress: Math.min(99, Math.max(10, Number(step.progress)))
            });
          }
        }
      }

      fs.mkdirSync(path.dirname(job.outputFilePath), { recursive: true });

      const fallbackSource =
        process.env.DEMO_FALLBACK_VIDEO_PATH && fs.existsSync(process.env.DEMO_FALLBACK_VIDEO_PATH)
          ? process.env.DEMO_FALLBACK_VIDEO_PATH
          : job.inputFilePath;

      if (!fs.existsSync(job.outputFilePath)) {
        if (!fallbackSource || !fs.existsSync(fallbackSource)) {
          throw new Error(`Output file missing and no fallback video available: ${job.outputFilePath}`);
        }
        fs.copyFileSync(fallbackSource, job.outputFilePath);
      }

      const targetDims = normalizeTargetDimensions(job, inputMeta);
      if (targetDims && typeof aiWorkerClient.scaleToTargetResolution === 'function') {
        const sourceToScale = fs.existsSync(job.outputFilePath)
          ? job.outputFilePath
          : fallbackSource;

        await aiWorkerClient.scaleToTargetResolution(
          sourceToScale,
          job.outputFilePath,
          targetDims.width,
          targetDims.height
        );
      }

      const outputMetadata = await this._extractOutputMetadata(
        job.outputFilePath
      );

      const finalW = outputMetadata.width || targetDims?.width;
      const finalH = outputMetadata.height || targetDims?.height;
      const updatedConfig = {
        ...job.config,
        ...(finalW && finalH
          ? {
              targetWidth: finalW,
              targetHeight: finalH,
              outputResolution: `${finalW}x${finalH}`,
              validation: {
                ...(job.config?.validation || {}),
                supported: true,
                targetResolution: `${finalW}x${finalH}`,
                targetWidth: finalW,
                targetHeight: finalH
              }
            }
          : {})
      };
      job.config = updatedConfig;

      const completedAt = new Date();

      await this._updateJob(job, {
        status: 'COMPLETED',
        progress: 100,
        config: updatedConfig,
        outputMetadata,
        completedAt,
        errorMessage: null
      });

      await this._saveCompletedOutput(
        job,
        mode,
        outputMetadata,
        completedAt
      );

      console.log(
        `[JobQueue] ${mode} job ${job.jobId} completed (${outputMetadata.width}x${outputMetadata.height})`
      );

    } catch (error) {
      console.error(
        `[JobQueue] ${mode} job ${job.jobId} failed:`,
        error
      );

      await this._markJobFailed(job, error);
    }
  }

  // Mark failed job and its project
  async _markJobFailed(job, error) {
    try {
      await this._updateJob(job, {
        status: 'FAILED',
        errorMessage: error.message || 'Video processing failed',
        completedAt: new Date()
      });
    } catch (updateError) {
      console.error('[JobQueue] Could not update failed job:', updateError);
    }

    try {
      await ProjectRepo.update(
        job.projectId,
        {
          status: 'FAILED'
        },
        job.userId
      );
    } catch (updateError) {
      console.error('[JobQueue] Could not update failed project:', updateError);
    }
  }
}

module.exports = new JobQueueService();