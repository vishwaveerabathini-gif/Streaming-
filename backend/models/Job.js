
const mongoose = require('mongoose');

const outputMetadataSchema = new mongoose.Schema({
  duration: { type: Number, default: 0 },
  width: { type: Number, default: 0 },
  height: { type: Number, default: 0 },
  resolutionLabel: { type: String, default: 'Unknown' },
  fps: { type: Number, default: 0 },
  frames: { type: Number, default: 0 },
  frameCountEstimated: { type: Boolean, default: false },
  bitrate: { type: Number, default: 0 },
  codec: { type: String, default: 'unknown' },
  audioCodec: { type: String, default: 'unknown' },
  fileSize: { type: Number, default: 0 },
  formatName: { type: String, default: '' }
}, { _id: false });

const jobSchema = new mongoose.Schema({
  jobId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  projectId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Project',
    required: true,
    index: true
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  mode: {
    type: String,
    enum: ['BASIC_ENHANCEMENT', 'NORMAL_SR', 'STREAMING_SR'],
    required: true
  },
  status: {
    type: String,
    enum: ['QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED'],
    default: 'QUEUED',
    index: true
  },
  progress: {
    type: Number,
    min: 0,
    max: 100,
    default: 0
  },
  config: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  },
  inputFilePath: {
    type: String,
    required: true
  },
  outputFilePath: {
    type: String,
    default: null
  },
  outputFileName: {
    type: String,
    default: null
  },
  outputMetadata: {
    type: outputMetadataSchema,
    default: null
  },
  errorMessage: {
    type: String,
    default: null
  },
  startedAt: {
    type: Date,
    default: null
  },
  completedAt: {
    type: Date,
    default: null
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
});

jobSchema.index({ userId: 1, createdAt: -1 });
jobSchema.index({ projectId: 1, userId: 1 });

module.exports = mongoose.models.Job || mongoose.model('Job', jobSchema);
