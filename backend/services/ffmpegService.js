
const { spawn, execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

/**
 * Extract video metadata using ffprobe JSON output.
 * Includes actual frame count when available.
 */
const getVideoMetadata = (filePath) => {
  return new Promise((resolve, reject) => {
    if (!fs.existsSync(filePath)) {
      return reject(new Error('File not found at ' + filePath));
    }

    const args = [
      '-v', 'quiet',
      '-count_frames',
      '-print_format', 'json',
      '-show_format',
      '-show_streams',
      filePath
    ];

    execFile('ffprobe', args, (error, stdout, stderr) => {
      if (error) {
        return reject(
          new Error(`Failed to inspect video: ${error.message} - ${stderr}`)
        );
      }

      try {
        const data = JSON.parse(stdout);

        const videoStream = data.streams?.find(
          s => s.codec_type === 'video'
        );

        const audioStream = data.streams?.find(
          s => s.codec_type === 'audio'
        );

        if (!videoStream) {
          return reject(new Error('No video stream found in file'));
        }

        const duration = parseFloat(
          videoStream.duration || data.format?.duration || 0
        );

        const width = parseInt(videoStream.width, 10);
        const height = parseInt(videoStream.height, 10);

        const bitrate = parseInt(
          videoStream.bit_rate || data.format?.bit_rate || 0,
          10
        );

        const codec = videoStream.codec_name || 'unknown';
        const audioCodec = audioStream
          ? audioStream.codec_name
          : 'none';

        // Calculate FPS
        let fps = 30;

        const frameRate =
          videoStream.avg_frame_rate ||
          videoStream.r_frame_rate;

        if (frameRate) {
          const parts = frameRate.split('/');

          if (parts.length === 2) {
            const numerator = parseFloat(parts[0]);
            const denominator = parseFloat(parts[1]);

            if (
              Number.isFinite(numerator) &&
              Number.isFinite(denominator) &&
              denominator > 0
            ) {
              fps = Math.round(
                (numerator / denominator) * 100
              ) / 100;
            }
          }
        }

        // Actual frame count from FFprobe
        const actualFrames = parseInt(
          videoStream.nb_read_frames ||
          videoStream.nb_frames,
          10
        );

        // Fallback estimate when FFprobe cannot provide frame count
        const estimatedFrames = Math.round(duration * fps);

        const hasActualFrameCount =
          Number.isFinite(actualFrames) && actualFrames > 0;

        const frames = hasActualFrameCount
          ? actualFrames
          : estimatedFrames;

        // Determine resolution label
        let resolutionLabel = `${height}p`;

        if (height >= 2160 || width >= 3840) {
          resolutionLabel = '4K';
        } else if (height >= 1440 || width >= 2560) {
          resolutionLabel = '1440p';
        } else if (height >= 1080 || width >= 1920) {
          resolutionLabel = '1080p';
        } else if (height >= 720 || width >= 1280) {
          resolutionLabel = '720p';
        } else if (height >= 480) {
          resolutionLabel = '480p';
        } else {
          resolutionLabel = '360p';
        }

        const stats = fs.statSync(filePath);

        resolve({
          duration: Math.round(duration * 100) / 100,
          width,
          height,
          resolutionLabel,
          fps,

          // Additional frame information
          frames,
          frameCountEstimated: !hasActualFrameCount,

          bitrate,
          codec,
          audioCodec,
          fileSize: stats.size,
          formatName: data.format?.format_name || 'unknown'
        });

      } catch (parseErr) {
        reject(
          new Error(
            'Failed to parse ffprobe output: ' + parseErr.message
          )
        );
      }
    });
  });
};

/**
 * Generate a thumbnail from a video file at a given timestamp.
 */
const generateThumbnail = (
  videoPath,
  outputPath,
  timestamp = 1.0
) => {
  return new Promise((resolve, reject) => {
    const dir = path.dirname(outputPath);

    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    const args = [
      '-y',
      '-ss', timestamp.toString(),
      '-i', videoPath,
      '-vframes', '1',
      '-vf', 'scale=640:-1',
      outputPath
    ];

    execFile('ffmpeg', args, (error) => {
      if (error) {
        // Fallback to timestamp 0 if the video is shorter than 1 sec
        const fallbackArgs = [
          '-y',
          '-ss', '0',
          '-i', videoPath,
          '-vframes', '1',
          '-vf', 'scale=640:-1',
          outputPath
        ];

        execFile('ffmpeg', fallbackArgs, (fbError) => {
          if (fbError) {
            return reject(
              new Error(
                `Thumbnail generation failed: ${fbError.message}`
              )
            );
          }

          resolve(outputPath);
        });

        return;
      }

      resolve(outputPath);
    });
  });
};

/**
 * Apply basic enhancement using real FFmpeg pixel filtering.
 */
const applyBasicEnhancement = (
  inputPath,
  outputPath,
  adjustments = {},
  duration = 30,
  onProgress = null
) => {
  return new Promise((resolve, reject) => {
    const dir = path.dirname(outputPath);

    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    // Default adjustment values
    let brightness =
      typeof adjustments.brightness === 'number'
        ? adjustments.brightness
        : 0;

    let contrast =
      typeof adjustments.contrast === 'number'
        ? adjustments.contrast
        : 1.0;

    let saturation =
      typeof adjustments.saturation === 'number'
        ? adjustments.saturation
        : 1.0;

    let sharpness =
      typeof adjustments.sharpness === 'number'
        ? adjustments.sharpness
        : 0;

    // Clamp values
    brightness = Math.max(-1.0, Math.min(1.0, brightness));
    contrast = Math.max(0.1, Math.min(2.5, contrast));
    saturation = Math.max(0.0, Math.min(3.0, saturation));
    sharpness = Math.max(0.0, Math.min(10.0, sharpness));

    // Construct filters
    const filters = [];

    filters.push(
      `eq=brightness=${brightness.toFixed(3)}:contrast=${contrast.toFixed(3)}:saturation=${saturation.toFixed(3)}`
    );

    if (sharpness > 0) {
      const lumaAmount = (sharpness * 0.25).toFixed(2);

      filters.push(
        `unsharp=luma_msize_x=5:luma_msize_y=5:luma_amount=${lumaAmount}:chroma_msize_x=5:chroma_msize_y=5:chroma_amount=0.0`
      );
    }

    const vfString = filters.join(',');

    const args = [
      '-y',
      '-i', inputPath,
      '-vf', vfString,
      '-c:v', 'libx264',
      '-preset', 'fast',
      '-crf', '18',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac',
      '-b:a', '192k',
      outputPath
    ];

    console.log(
      `[FFmpeg] Running command: ffmpeg ${args.join(' ')}`
    );

    const ffmpegProcess = spawn('ffmpeg', args);

    let stderrBuffer = '';

    ffmpegProcess.stderr.on('data', (data) => {
      const chunk = data.toString();
      stderrBuffer += chunk;

      // Parse progress: time=HH:MM:SS.ms
      const match = chunk.match(
        /time=(\d{2}):(\d{2}):(\d{2}\.\d{2})/
      );

      if (match && duration > 0 && onProgress) {
        const hours = parseInt(match[1], 10);
        const minutes = parseInt(match[2], 10);
        const seconds = parseFloat(match[3]);

        const currentSec =
          hours * 3600 + minutes * 60 + seconds;

        const percent = Math.min(
          99,
          Math.round((currentSec / duration) * 100)
        );

        onProgress(percent);
      }
    });

    ffmpegProcess.on('close', (code) => {
      if (code === 0) {
        if (onProgress) {
          onProgress(100);
        }

        resolve({
          outputPath,
          adjustments: {
            brightness,
            contrast,
            saturation,
            sharpness
          }
        });
      } else {
        reject(
          new Error(
            `FFmpeg process failed with exit code ${code}: ${stderrBuffer.slice(-400)}`
          )
        );
      }
    });

    ffmpegProcess.on('error', (err) => {
      reject(
        new Error(`FFmpeg spawn error: ${err.message}`)
      );
    });
  });
};

module.exports = {
  getVideoMetadata,
  generateThumbnail,
  applyBasicEnhancement
};
