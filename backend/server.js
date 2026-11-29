const express = require('express');
const cors = require('cors');
const path = require('path');
const config = require('./config/config');
const { connectDB, getDBStatus } = require('./config/db');

// Route imports
const authRoutes = require('./routes/authRoutes');
const projectRoutes = require('./routes/projectRoutes');
const jobRoutes = require('./routes/jobRoutes');
const healthRoutes = require('./routes/healthRoutes');
const mediaRoutes = require('./routes/mediaRoutes');

const app = express();

// Security and middleware
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Logging middleware in dev
app.use((req, res, next) => {
  if (req.path !== '/api/health') {
    console.log(`[HTTP] ${req.method} ${req.path}`);
  }
  next();
});

// Mount API routes
app.use('/api/auth', authRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/jobs', jobRoutes);
app.use('/api', healthRoutes);
app.use('/api/media', mediaRoutes);

// Serve built frontend assets if dist folder exists
const frontendDistPath = path.resolve(__dirname, '../frontend/dist');
if (require('fs').existsSync(frontendDistPath)) {
  console.log(`[Static] Serving frontend from ${frontendDistPath}`);
  app.use(express.static(frontendDistPath));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) {
      return next();
    }
    res.sendFile(path.join(frontendDistPath, 'index.html'));
  });
} else {
  // Root greeting fallback
  app.get('/', (req, res) => {
    res.json({
      app: 'Advanced Video Enhancement and Super Resolution Platform API',
      version: '1.0.0',
      documentation: '/api/health',
      status: 'online'
    });
  });
}

// Central Error Handling Middleware
app.use((err, req, res, next) => {
  console.error('[Error]', err.stack || err.message);

  if (err.name === 'MulterError') {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        success: false,
        error: `File is too large. Maximum allowed size is ${config.MAX_FILE_SIZE_BYTES / (1024 * 1024)}MB.`
      });
    }
    return res.status(400).json({
      success: false,
      error: `Upload error: ${err.message}`
    });
  }

  res.status(err.status || 500).json({
    success: false,
    error: err.message || 'Internal server error occurred.'
  });
});

// Initialize database and start listening
const startServer = async () => {
  try {
    await connectDB();
    const dbStatus = getDBStatus();

    app.listen(config.PORT, () => {
      console.log('================================================================');
      console.log(`  PLATFORM BACKEND RUNNING ON http://localhost:${config.PORT}`);
      console.log(`  Database Status: ${dbStatus.type}`);
      console.log(`  Upload Directory: ${config.UPLOAD_DIR}`);
      console.log(`  Output Directory: ${config.OUTPUT_DIR}`);
      console.log(`  AI Worker Target: ${config.AI_WORKER_URL || '(Awaiting model endpoint connection)'}`);
      console.log('================================================================');
    });
  } catch (err) {
    console.error('Fatal server boot error:', err);
    process.exit(1);
  }
};

startServer();

module.exports = app;
