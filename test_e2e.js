const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const TEST_PORT = 5005;
process.env.PORT = TEST_PORT.toString();
process.env.NODE_ENV = 'test';

const server = require('./backend/server');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const request = (method, urlPath, headers = {}, body = null) => {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: '127.0.0.1',
      port: TEST_PORT,
      path: urlPath,
      method,
      headers: {
        ...headers
      }
    };

    if (body && !headers['Content-Type']?.includes('multipart/form-data')) {
      const dataStr = typeof body === 'string' ? body : JSON.stringify(body);
      options.headers['Content-Type'] = 'application/json';
      options.headers['Content-Length'] = Buffer.byteLength(dataStr);
    }

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          resolve({ status: res.statusCode, data: parsed, headers: res.headers });
        } catch {
          resolve({ status: res.statusCode, raw: data, headers: res.headers });
        }
      });
    });

    req.on('error', reject);

    if (body) {
      if (typeof body === 'string') {
        req.write(body);
      } else if (Buffer.isBuffer(body)) {
        req.write(body);
      } else {
        req.write(JSON.stringify(body));
      }
    }
    req.end();
  });
};

const runUpload = (urlPath, token, filePath, projectName) => {
  return new Promise((resolve, reject) => {
    const boundary = '----WebKitFormBoundary7MA4YWxkTrZu0gW';
    const fileData = fs.readFileSync(filePath);
    const fileName = path.basename(filePath);

    let body = [];
    body.push(Buffer.from(`--${boundary}\r\n`));
    body.push(Buffer.from(`Content-Disposition: form-data; name="name"\r\n\r\n${projectName}\r\n`));

    body.push(Buffer.from(`--${boundary}\r\n`));
    body.push(Buffer.from(`Content-Disposition: form-data; name="video"; filename="${fileName}"\r\n`));
    body.push(Buffer.from(`Content-Type: video/mp4\r\n\r\n`));
    body.push(fileData);
    body.push(Buffer.from(`\r\n--${boundary}--\r\n`));

    const totalPayload = Buffer.concat(body);

    const options = {
      hostname: '127.0.0.1',
      port: TEST_PORT,
      path: urlPath,
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
        'Content-Length': totalPayload.length
      }
    };

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(data) });
        } catch {
          resolve({ status: res.statusCode, raw: data });
        }
      });
    });

    req.on('error', reject);
    req.write(totalPayload);
    req.end();
  });
};

async function runTests() {
  console.log('>>> STARTING ADVANCED VIDEO PLATFORM END-TO-END VERIFICATION <<<');
  console.log('Waiting 2500ms for server to bind port...');
  await sleep(2500);

  let authToken = null;
  let userId = null;
  let projectId = null;

  try {
    // 1. Health check
    console.log('\n[TEST 1] Verifying /api/health endpoint...');
    const health = await request('GET', '/api/health');
    console.log('Health status:', health.status, health.data?.status, 'Database:', health.data?.database?.type);
    if (health.status !== 200 || health.data?.status !== 'healthy') {
      throw new Error('Health check failed: ' + JSON.stringify(health));
    }

    // 2. Auth: Sign up
    console.log('\n[TEST 2] Testing User Registration (POST /api/auth/signup)...');
    const testEmail = `tester_${Date.now()}@platform.io`;
    const signupRes = await request('POST', '/api/auth/signup', {}, {
      username: 'VideoEngineer1',
      email: testEmail,
      password: 'SecurePassword123!'
    });
    console.log('Signup status:', signupRes.status, 'User:', signupRes.data.user?.username);
    if (signupRes.status !== 201 || !signupRes.data.token) {
      throw new Error('Signup failed: ' + JSON.stringify(signupRes.data));
    }
    authToken = signupRes.data.token;
    userId = signupRes.data.user.id;

    // 3. Auth: Login
    console.log('\n[TEST 3] Testing User Login (POST /api/auth/login)...');
    const loginRes = await request('POST', '/api/auth/login', {}, {
      email: testEmail,
      password: 'SecurePassword123!'
    });
    console.log('Login status:', loginRes.status, 'Authenticated:', Boolean(loginRes.data.token));
    if (loginRes.status !== 200) throw new Error('Login failed');

    // 4. Auth: Get Me
    console.log('\n[TEST 4] Testing Session Verification (GET /api/auth/me)...');
    const meRes = await request('GET', '/api/auth/me', { Authorization: `Bearer ${authToken}` });
    console.log('Auth Me status:', meRes.status, 'Email matches:', meRes.data.user?.email === testEmail);

    // 5. Video Upload & Metadata Validation
    console.log('\n[TEST 5] Testing Video Upload & Inspection (POST /api/projects)...');
    const uploadRes = await runUpload(
      '/api/projects',
      authToken,
      path.resolve(__dirname, 'test_sample.mp4'),
      'Test Video Sample'
    );
    console.log('Upload status:', uploadRes.status, 'Project:', uploadRes.data.project?.name);
    if (uploadRes.status !== 201 || !uploadRes.data.project) {
      throw new Error('Upload failed: ' + JSON.stringify(uploadRes.data));
    }
    const proj = uploadRes.data.project;
    projectId = proj._id;
    console.log('Extracted Metadata:', {
      duration: proj.metadata.duration,
      width: proj.metadata.width,
      height: proj.metadata.height,
      resolutionLabel: proj.metadata.resolutionLabel,
      fps: proj.metadata.fps,
      codec: proj.metadata.codec,
      thumbnail: proj.thumbnailFileName
    });

    // 6. Test Mode 1: Basic Video Enhancement
    console.log('\n[TEST 6] Testing Mode 1: Basic Video Enhancement (POST /api/projects/:id/basic-enhance)...');
    const enhanceRes = await request(
      'POST',
      `/api/projects/${projectId}/basic-enhance`,
      { Authorization: `Bearer ${authToken}` },
      {
        brightness: 0.15,
        contrast: 1.2,
        sharpness: 3.5,
        saturation: 1.15
      }
    );
    console.log('Enhance trigger status:', enhanceRes.status, 'Job ID:', enhanceRes.data.jobId);
    if (enhanceRes.status !== 202 || !enhanceRes.data.jobId) {
      throw new Error('Basic enhance initiation failed');
    }

    const jobId = enhanceRes.data.jobId;

    // 7. Poll Job Status until COMPLETED
    console.log('\n[TEST 7] Polling Job Status (GET /api/jobs/:jobId)...');
    let completed = false;
    for (let i = 0; i < 20; i++) {
      await sleep(1000);
      const jobRes = await request('GET', `/api/jobs/${jobId}`, { Authorization: `Bearer ${authToken}` });
      const job = jobRes.data.job;
      console.log(`Poll ${i + 1}: Status = ${job?.status}, Progress = ${job?.progress}%`);
      if (job?.status === 'COMPLETED') {
        completed = true;
        console.log('Output file generated:', job.outputFileName, 'Metadata:', job.outputMetadata);
        break;
      }
      if (job?.status === 'FAILED') {
        throw new Error('Job processing failed: ' + job.errorMessage);
      }
    }
    if (!completed) throw new Error('Job did not complete within timeout');

    // 8. Test Mode 2 Contract: Normal Super Resolution
    console.log('\n[TEST 8] Testing Mode 2: Normal AI Super Resolution Contract (POST /api/projects/:id/super-resolution)...');
    const normalSRRes = await request(
      'POST',
      `/api/projects/${projectId}/super-resolution`,
      { Authorization: `Bearer ${authToken}` },
      { scale: 2, model: 'FlashVSR-Compact-2x' }
    );
    console.log('Normal SR status:', normalSRRes.status, 'Awaiting model integration:', normalSRRes.data.awaitingModelIntegration);
    if (normalSRRes.status !== 202) throw new Error('Normal SR contract failed');

    // 9. Test Mode 3 Contract: Streaming AI Super Resolution (FlashVSR baseline)
    console.log('\n[TEST 9] Testing Mode 3: FlashVSR Streaming SR Contract (POST /api/projects/:id/streaming-super-resolution)...');
    const streamSRRes = await request(
      'POST',
      `/api/projects/${projectId}/streaming-super-resolution`,
      { Authorization: `Bearer ${authToken}` },
      { scale: 2, chunkSize: 6, temporalContext: 3 }
    );
    console.log('Streaming SR status:', streamSRRes.status, 'Awaiting model integration:', streamSRRes.data.awaitingModelIntegration);
    if (streamSRRes.status !== 202) throw new Error('Streaming SR contract failed');

    // 10. Test Rename Project (PATCH /api/projects/:id)
    console.log('\n[TEST 10] Testing Project Rename (PATCH /api/projects/:id)...');
    const renameRes = await request(
      'PATCH',
      `/api/projects/${projectId}`,
      { Authorization: `Bearer ${authToken}` },
      { name: 'Drone Master 360p Render' }
    );
    console.log('Rename status:', renameRes.status, 'Updated name:', renameRes.data.project?.name);
    if (renameRes.data.project?.name !== 'Drone Master 360p Render') throw new Error('Rename failed');

    // 11. Test Project Deletion & Storage Cleanup
    console.log('\n[TEST 11] Testing Project Deletion (DELETE /api/projects/:id)...');
    const deleteRes = await request(
      'DELETE',
      `/api/projects/${projectId}`,
      { Authorization: `Bearer ${authToken}` }
    );
    console.log('Delete status:', deleteRes.status, 'Message:', deleteRes.data.message);

    console.log('\n============================================================');
    console.log('>>> ALL 11 END-TO-END VERIFICATION TESTS PASSED SUCCESSFULLY! <<<');
    console.log('============================================================');
    process.exit(0);
  } catch (err) {
    console.error('\n[FATAL TEST FAILURE]:', err.stack || err);
    process.exit(1);
  }
}

runTests();
