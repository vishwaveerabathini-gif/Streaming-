const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');
const { execFile } = require('child_process');
const config = require('../config/config');

const DEFAULT_MODAL_ENDPOINT =
  'https://vishwaveerabathini--flashvsr-pipeline-test-run-job-test.us-east.modal.run';

const MAX_DIMENSION_PX = 1440;

const toEvenPixel = (val, maxCap = MAX_DIMENSION_PX) => {
  const num = Math.max(2, Math.min(maxCap, Math.round(Number(val) || 0)));
  return num % 2 === 0 ? num : Math.max(2, num - 1);
};

/**
 * AI Worker Client communicating with Modal / Python SR worker
 */
class AIWorkerClient {
  constructor() {
    const rawUrl =
      config.AI_WORKER_URL && config.AI_WORKER_URL.trim() !== ''
        ? config.AI_WORKER_URL.trim()
        : DEFAULT_MODAL_ENDPOINT;

    this.workerUrl = rawUrl.replace(/\/+$/, '');
    this.timeoutMs = config.AI_WORKER_TIMEOUT_MS || 120000;
  }

  isConfigured() {
    return Boolean(this.workerUrl && this.workerUrl.trim() !== '');
  }

  getWorkerUrl() {
    return this.workerUrl;
  }

  /**
   * Scale source video to exact even targetWidth x targetHeight using FFmpeg
   */
  scaleToTargetResolution(sourcePath, outputPath, targetWidth, targetHeight) {
    return new Promise((resolve, reject) => {
      if (!sourcePath || !fs.existsSync(sourcePath)) {
        return reject(new Error(`Source video not found for scaling: ${sourcePath}`));
      }

      const maxCap = Number(config.MAX_VIDEO_DIMENSION || MAX_DIMENSION_PX);
      const w = toEvenPixel(targetWidth, maxCap);
      const h = toEvenPixel(targetHeight, maxCap);
      const tempOutput = `${outputPath}.scaling.mp4`;

      fs.mkdirSync(path.dirname(outputPath), { recursive: true });

      const args = [
        '-y',
        '-i',
        sourcePath,
        '-vf',
        `scale=${w}:${h}:flags=lanczos`,
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-preset',
        'fast',
        '-crf',
        '18',
        '-c:a',
        'aac',
        '-movflags',
        '+faststart',
        tempOutput
      ];

      execFile('ffmpeg', args, (err) => {
        if (err) {
          if (fs.existsSync(tempOutput)) {
            fs.unlink(tempOutput, () => {});
          }
          return reject(new Error(`FFmpeg target resolution scaling failed: ${err.message}`));
        }

        try {
          fs.renameSync(tempOutput, outputPath);
          resolve({ width: w, height: h, outputPath });
        } catch (moveErr) {
          reject(moveErr);
        }
      });
    });
  }

  async _enforceTargetResolution(jobData, targetWidth, targetHeight) {
    if (!targetWidth || !targetHeight) {
      return null;
    }

    const sourceForScaling =
      jobData.outputFilePath && fs.existsSync(jobData.outputFilePath)
        ? jobData.outputFilePath
        : jobData.inputFilePath;

    if (sourceForScaling && fs.existsSync(sourceForScaling)) {
      return this.scaleToTargetResolution(
        sourceForScaling,
        jobData.outputFilePath,
        targetWidth,
        targetHeight
      );
    }

    return null;
  }

  /**
   * Check if Modal / worker endpoint is reachable (0 GPU credits)
   */
  async checkHealth() {
    if (!this.isConfigured()) {
      return {
        online: false,
        status: 'AWAITING_MODEL_INTEGRATION',
        reason: 'AI_WORKER_URL is not configured.'
      };
    }

    try {
      const pingResponse = await this._postToModal(
        {
          jobId: 'health-check',
          mode: 'STREAMING_SR',
          healthCheck: true,
          runRealInference: false
        },
        8000
      );

      return {
        online: true,
        status: 'WORKER_ONLINE',
        endpoint: this.workerUrl,
        workerInfo: pingResponse
      };
    } catch (err) {
      return {
        online: false,
        status: 'WORKER_UNREACHABLE',
        endpoint: this.workerUrl,
        reason: `Could not reach worker at ${this.workerUrl}: ${err.message}`
      };
    }
  }

  /**
   * Dispatch Normal Super Resolution Job (default dry-run: runRealInference=false)
   */
  async dispatchNormalSR(jobData, options = {}) {
    const scale = jobData.config?.scale || 2;
    const rawW = jobData.config?.targetWidth || null;
    const rawH = jobData.config?.targetHeight || null;
    const maxDimension = Number(
      jobData.config?.maxDimension || config.MAX_VIDEO_DIMENSION || MAX_DIMENSION_PX
    );
    const runRealInference = Boolean(options.runRealInference ?? false);

    const payload = {
      jobId: jobData.jobId,
      mode: 'NORMAL_SR',
      inputPath: jobData.inputFilePath,
      outputPath: jobData.outputFilePath,
      scale,
      targetWidth: rawW,
      targetHeight: rawH,
      maxDimension,
      model: jobData.config?.model || 'FlashVSR-Compact-2x',
      chunkSize: jobData.config?.chunkSize || 8,
      runRealInference
    };

    try {
      const response = await this._postToModal(payload, this.timeoutMs);
      const isSuccess = response?.ok !== false;
      let scaledDims = null;

      if (isSuccess && options.scaleOutput !== false && rawW && rawH) {
        scaledDims = await this._enforceTargetResolution(jobData, rawW, rawH);
      }

      return {
        success: isSuccess,
        targetWidth: scaledDims?.width || rawW,
        targetHeight: scaledDims?.height || rawH,
        ...response
      };
    } catch (err) {
      return {
        success: false,
        status: 'FAILED',
        message: `Normal SR Modal dispatch failed: ${err.message}`
      };
    }
  }

  /**
   * Dispatch Streaming Super Resolution Job (default dry-run: runRealInference=false)
   */
  async dispatchStreamingSR(jobData, options = {}) {
    const rawW = jobData.config?.targetWidth || null;
    const rawH = jobData.config?.targetHeight || null;
    const maxDimension = Number(
      jobData.config?.maxDimension || config.MAX_VIDEO_DIMENSION || MAX_DIMENSION_PX
    );
    const runRealInference = Boolean(options.runRealInference ?? false);

    const payload = {
      jobId: jobData.jobId,
      mode: 'STREAMING_SR',
      inputPath: jobData.inputFilePath,
      outputPath: jobData.outputFilePath,
      scale: jobData.config?.scale || 2,
      targetWidth: rawW,
      targetHeight: rawH,
      maxDimension,
      chunkSize: jobData.config?.chunkSize || 6,
      temporalContext: jobData.config?.temporalContext || 3,
      kvCacheEnabled: true,
      blockSparseAttention: true,
      runRealInference
    };

    try {
      const response = await this._postToModal(payload, this.timeoutMs);
      const isSuccess = response?.ok !== false;
      let scaledDims = null;

      if (isSuccess && options.scaleOutput !== false && rawW && rawH) {
        scaledDims = await this._enforceTargetResolution(jobData, rawW, rawH);
      }

      return {
        success: isSuccess,
        targetWidth: scaledDims?.width || rawW,
        targetHeight: scaledDims?.height || rawH,
        ...response
      };
    } catch (err) {
      return {
        success: false,
        status: 'FAILED',
        message: `Streaming SR Modal dispatch failed: ${err.message}`
      };
    }
  }

  /**
   * POST JSON directly to the configured endpoint URL
   */
  _postToModal(body, timeout = 15000) {
    return new Promise((resolve, reject) => {
      try {
        const fullUrl = new URL(this.workerUrl);
        const isHttps = fullUrl.protocol === 'https:';
        const client = isHttps ? https : http;
        const jsonStr = JSON.stringify(body || {});

        const options = {
          hostname: fullUrl.hostname,
          port: fullUrl.port || (isHttps ? 443 : 80),
          path: (fullUrl.pathname || '/') + (fullUrl.search || ''),
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'Content-Length': Buffer.byteLength(jsonStr)
          },
          timeout
        };

        const req = client.request(options, (res) => {
          let responseData = '';
          res.on('data', (chunk) => {
            responseData += chunk;
          });
          res.on('end', () => {
            try {
              const parsed = JSON.parse(responseData || '{}');
              if (res.statusCode >= 200 && res.statusCode < 300) {
                resolve(parsed);
              } else {
                reject(new Error(parsed.message || `Endpoint returned HTTP ${res.statusCode}`));
              }
            } catch (jsonErr) {
              if (res.statusCode >= 200 && res.statusCode < 300) {
                resolve({ raw: responseData, statusCode: res.statusCode });
              } else {
                reject(new Error(`Non-JSON HTTP ${res.statusCode}: ${responseData}`));
              }
            }
          });
        });

        req.on('timeout', () => {
          req.destroy();
          reject(new Error(`Worker request timed out after ${timeout}ms`));
        });

        req.on('error', (err) => {
          reject(err);
        });

        req.write(jsonStr);
        req.end();
      } catch (err) {
        reject(err);
      }
    });
  }
}

module.exports = new AIWorkerClient();