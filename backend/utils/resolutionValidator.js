/**
 * Resolution profiles and resource estimation utility
 */

const RESOLUTION_PROFILES = {
  '360p': { width: 640, height: 360, maxUpscale: '720p', supportedScales: [2] },
  '480p': { width: 854, height: 480, maxUpscale: '960p', supportedScales: [1.5, 2] },
  '720p': { width: 1280, height: 720, maxUpscale: '1080p', supportedScales: [1.5] },
  '1080p': { width: 1920, height: 1080, maxUpscale: '1440p', supportedScales: [1.33] }
};

/**
 * Standard supported resolution tiers
 */
const RESOLUTION_TIERS = [
  { label: '360p', width: 640, height: 360, vramRequiredMb: 2048 },
  { label: '480p', width: 854, height: 480, vramRequiredMb: 3072 },
  { label: '720p', width: 1280, height: 720, vramRequiredMb: 4096 },
  { label: '1080p', width: 1920, height: 1080, vramRequiredMb: 6144 },
  { label: '1440p', width: 2560, height: 1440, vramRequiredMb: 10240 },
  { label: '4K', width: 3840, height: 2160, vramRequiredMb: 16384 }
];

/**
 * Validate requested super resolution against input resolution and resource limits
 */
const validateResolution = (inputWidth, inputHeight, targetScale, mode = 'NORMAL_SR') => {
  const pixelCount = inputWidth * inputHeight;
  const targetWidth = Math.round(inputWidth * targetScale);
  const targetHeight = Math.round(inputHeight * targetScale);
  const targetPixelCount = targetWidth * targetHeight;

  // Maximum allowed target resolution to prevent OOM
  // Free T4 GPU (Colab/Kaggle ~15-16GB VRAM) chunked limit:
  // For Normal SR: max target 1440p (2560x1440 ~ 3.68M pixels)
  // For Streaming SR: causal chunk processing allows up to 1080p or 1440p depending on chunk size
  const MAX_PIXEL_COUNT = 2560 * 1440; // 1440p

  if (targetPixelCount > MAX_PIXEL_COUNT) {
    return {
      supported: false,
      reason: `Target resolution (${targetWidth}x${targetHeight}) exceeds platform ceiling (1440p). Please select a lower upscale factor or lower input resolution.`,
      targetWidth,
      targetHeight,
      suggestedScale: targetScale === 4 ? 2 : 1.5,
      suggestedProfile: '1080p'
    };
  }

  // Check 1080p input
  if (inputHeight >= 1080 && targetScale > 2) {
    return {
      supported: false,
      reason: `Input resolution is already 1080p or higher. Upscaling beyond 2x requires dedicated enterprise GPU clusters (>24GB VRAM) and is not supported in the free tier profile.`,
      targetWidth,
      targetHeight,
      suggestedScale: 1.5,
      suggestedProfile: '1440p'
    };
  }

  // Calculate estimated VRAM requirement (chunked processing)
  // For chunk size of 6 frames at target resolution:
  const bytesPerPixelFloat16 = 2; // FP16
  const channels = 64; // typical intermediate feature channels
  const chunkFrames = mode === 'STREAMING_SR' ? 6 : 8;
  const intermediateVramBytes = chunkFrames * targetPixelCount * channels * bytesPerPixelFloat16;
  const intermediateVramMb = Math.round(intermediateVramBytes / (1024 * 1024));

  return {
    supported: true,
    inputResolution: `${inputWidth}x${inputHeight}`,
    targetResolution: `${targetWidth}x${targetHeight}`,
    targetWidth,
    targetHeight,
    estimatedVramMb: intermediateVramMb + 1024, // +1GB model weights baseline
    mode
  };
};

/**
 * Get recommended output resolution profiles for a given input resolution
 */
const getRecommendedProfiles = (width, height) => {
  const currentP = height >= 1080 ? '1080p' : height >= 720 ? '720p' : height >= 480 ? '480p' : '360p';

  switch (currentP) {
    case '360p':
      return [
        { scale: 2, target: '720p', supported: true, recommended: true, description: '360p -> 720p (HD Ready)' },
        { scale: 3, target: '1080p', supported: true, recommended: false, description: '360p -> 1080p (Full HD)' }
      ];
    case '480p':
      return [
        { scale: 1.5, target: '720p', supported: true, recommended: true, description: '480p -> 720p (HD Ready)' },
        { scale: 2, target: '960p', supported: true, recommended: false, description: '480p -> 960p (Enhanced)' },
        { scale: 2.25, target: '1080p', supported: true, recommended: false, description: '480p -> 1080p (Full HD)' }
      ];
    case '720p':
      return [
        { scale: 1.5, target: '1080p', supported: true, recommended: true, description: '720p -> 1080p (Full HD)' },
        { scale: 2, target: '1440p', supported: true, recommended: false, description: '720p -> 1440p (2K QHD, subject to GPU limits)' }
      ];
    case '1080p':
      return [
        { scale: 1.33, target: '1440p', supported: true, recommended: true, description: '1080p -> 1440p (2K QHD)' },
        { scale: 2, target: '4K', supported: false, recommended: false, description: '1080p -> 4K (Exceeds free tier limits)' }
      ];
    default:
      return [
        { scale: 2, target: 'Enhanced', supported: true, recommended: true, description: '2x Super Resolution' }
      ];
  }
};

module.exports = {
  validateResolution,
  getRecommendedProfiles,
  RESOLUTION_PROFILES,
  RESOLUTION_TIERS
};
