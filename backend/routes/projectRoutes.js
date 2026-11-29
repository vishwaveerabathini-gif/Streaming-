const express = require('express');
const router = express.Router();
const projectController = require('../controllers/projectController');
const authenticate = require('../middleware/auth');
const upload = require('../middleware/upload');

// All project routes require authentication
router.use(authenticate);

router.get('/', projectController.getProjects);
router.post('/', upload.single('video'), projectController.createProject);
router.get('/:id', projectController.getProjectById);
router.patch('/:id', projectController.updateProject);
router.delete('/:id', projectController.deleteProject);

// Video Processing Modes
router.post('/:id/basic-enhance', projectController.basicEnhance);
router.post('/:id/super-resolution', projectController.superResolution);
router.post('/:id/streaming-super-resolution', projectController.streamingSuperResolution);

module.exports = router;