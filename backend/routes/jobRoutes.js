const express = require('express');
const router = express.Router();
const jobController = require('../controllers/jobController');
const authenticate = require('../middleware/auth');

router.use(authenticate);

router.get('/:jobId', jobController.getJobStatus);
router.get('/:jobId/result', jobController.getJobResult);

module.exports = router;
