
const mongoose = require('mongoose');

// Video metadata schema shared by original and enhanced videos
const videoMetadataSchema = new mongoose.Schema(
  {
    duration: {
      type: Number,
      default: 0
    },
    width: {
      type: Number,
      default: 0
    },
    height: {
      type: Number,
      default: 0
    },
    resolutionLabel: {
      type: String,
      default: 'Unknown'
    },
    fps: {
      type: Number,
      default: 0
    },
    frames: {
      type: Number,
      default: 0
    },
    frameCountEstimated: {
      type: Boolean,
      default: false
    },
    bitrate: {
      type: Number,
      default: 0
    },
    codec: {
      type: String,
      default: 'unknown'
    },
    audioCodec: {
      type: String,
      default: 'unknown'
    },
    fileSize: {
      type: Number,
      default: 0
    },
    formatName: {
      type: String,
      default: ''
    }
  },
  {
    _id: false
  }
);

const projectSchema = new mongoose.Schema({
  // Account ownership: every project belongs to one user
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },

  name: {
    type: String,
    required: [true, 'Project name is required'],
    trim: true,
    default: 'Untitled Video Project',
    maxlength: 100
  },

  // Original video information
  originalFileName: {
    type: String,
    required: true
  },

  storedFileName: {
    type: String,
    required: true
  },

  filePath: {
    type: String,
    required: true
  },

  thumbnailFileName: {
    type: String,
    default: ''
  },

  mimeType: {
    type: String,
    required: true
  },

  fileSize: {
    type: Number,
    required: true
  },

  // Original video metadata
  metadata: {
    duration: {
      type: Number,
      required: true
    },
    width: {
      type: Number,
      required: true
    },
    height: {
      type: Number,
      required: true
    },
    resolutionLabel: {
      type: String,
      default: '720p'
    },
    fps: {
      type: Number,
      default: 30
    },
    frames: {
      type: Number,
      default: 0
    },
    frameCountEstimated: {
      type: Boolean,
      default: false
    },
    bitrate: {
      type: Number,
      default: 0
    },
    codec: {
      type: String,
      default: 'h264'
    },
    audioCodec: {
      type: String,
      default: 'aac'
    },
    fileSize: {
      type: Number,
      default: 0
    },
    formatName: {
      type: String,
      default: ''
    }
  },

  status: {
    type: String,
    enum: ['READY', 'PROCESSING', 'COMPLETED', 'FAILED'],
    default: 'READY'
  },

  latestJobId: {
    type: String,
    default: null
  },

  // Latest enhanced video information
  latestOutput: {
    fileName: {
      type: String,
      default: null
    },

    filePath: {
      type: String,
      default: null
    },

    mode: {
      type: String,
      enum: ['BASIC_ENHANCEMENT', 'NORMAL_SR', 'STREAMING_SR', null],
      default: null
    },

    config: {
      type: mongoose.Schema.Types.Mixed,
      default: null
    },

    // Stores enhanced video metadata including frame count
    metadata: {
      type: videoMetadataSchema,
      default: undefined
    },

    completedAt: {
      type: Date,
      default: null
    }
  },

  createdAt: {
    type: Date,
    default: Date.now
  },

  updatedAt: {
    type: Date,
    default: Date.now
  }
});

// Account-wise project listing optimization
projectSchema.index({ userId: 1, createdAt: -1 });

// Update timestamp whenever project is saved
projectSchema.pre('save', function (next) {
  this.updatedAt = new Date();
  next();
});

module.exports =
  mongoose.models.Project ||
  mongoose.model('Project', projectSchema);
