# Advanced Video Enhancement & Super Resolution Platform

A minimal, professional video enhancement and super-resolution platform designed with a clean monochrome aesthetic (pure black background, white typography) and engineered for future integration with the **FlashVSR** research paper architecture.

---

## Key Capabilities & Modes

The platform supports three distinct video processing modes:

### 1. Basic Video Enhancement (Active & Operational)
- **Pixel-Level Processing**: Real hardware-accelerated FFmpeg pixel transformations (brightness, contrast, sharpness, saturation).
- **Comparison Engine**: Real-time Before/After preview with Split-Screen Slider, Side-by-Side comparison, and Instant Toggle modes.
- **Audio & Video Preservation**: Original audio track and video synchronization are retained without degradation.
- **Asynchronous Job Pipeline**: Asynchronous background queue tracking real FFmpeg frame rendering (`QUEUED`, `PROCESSING [0-100%]`, `COMPLETED`, `FAILED`).

### 2. Normal AI Video Super Resolution
- **Profiles**: 2x and 4x upscaling subject to input resolution and GPU VRAM constraints.
- **Chunked Processing**: Frame batches (8 frames/chunk) bounded to prevent GPU Out-of-Memory (OOM) crashes.
- **Architectural Honesty**: Clearly displays "Awaiting Model Integration" until the standalone Python AI worker is connected. Processing is never simulated.

### 3. Streaming AI Video Super Resolution (FlashVSR Baseline)
- **Causal Temporal Architecture**: Sequential processing where frames only attend to past temporal context (K=3 frames).
- **Dynamic Temporal KV Cache**: Stores Key/Value activations of previous temporal frames to eliminate redundant calculations.
- **Locality-Constrained Attention**: Temporal cross-attention restricted to local neighborhood.
- **Memory-Efficient Disk Streaming**: Frames are written directly to the output container frame-by-frame; the entire high-resolution video is never loaded into GPU memory.

---

## Resolution-Aware Processing Rules

To maintain stable performance and prevent GPU memory allocation failures:
- **360p Input**: Upscale to 720p (2x) or 1080p (3x).
- **480p Input**: Upscale to 720p (1.5x) or 960p (2x).
- **720p Input**: Upscale to 1080p (1.5x) or 1440p (2x).
- **1080p Input**: Upscale to 1440p (1.33x). 4K upscale is restricted on free-tier GPU hardware.
- **Duration Constraint**: Maximum input video duration is strictly enforced at **30 seconds** on both frontend and backend.
- **Project Limits**: Maximum **10 saved projects** per user workspace.

---

## Directory Organization

```
streaming/
├── backend/
│   ├── config/             # Environment, limits & DB connection (Atlas / local store)
│   ├── controllers/        # Auth, Project, Job, Media controllers
│   ├── middleware/         # JWT Auth, Multer video upload validation
│   ├── models/             # User, Project, Job MongoDB schemas
│   ├── routes/             # REST API routes
│   ├── services/           # FFmpeg engine, job queue, store repository, AI client
│   ├── utils/              # Resolution validator & resource estimator
│   ├── package.json
│   └── server.js
├── frontend/
│   ├── src/
│   │   ├── api/            # Axios API client with auth interceptors
│   │   ├── context/        # Auth context (session persistence, login, signup)
│   │   ├── components/     # CompareSlider, MetadataDisplay, Mode panels, Navbar
│   │   ├── pages/          # LoginPage, SignupPage, DashboardPage, ProjectEditorPage
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── dist/               # Production compiled SPA
│   ├── package.json
│   ├── vite.config.js
│   └── tailwind.config.js
├── python-worker/
│   ├── engines/
│   │   ├── flashvsr_stream.py # FlashVSR causal temporal attention & KV cache
│   │   ├── normal_sr.py       # Chunk-buffered 2x/4x super-resolution
│   │   └── memory_manager.py  # VRAM monitor & adaptive chunk calculator
│   ├── colab_worker_runner.ipynb # 1-click Free Google Colab / Kaggle runner
│   ├── requirements.txt
│   ├── worker.py              # FastAPI inference service
│   └── README.md
├── uploads/                # Isolated video storage
├── outputs/                # Processed video storage
├── .env.example
├── test_e2e.js             # Automated end-to-end integration test suite
└── package.json            # Root workspace scripts
```

---

## Getting Started

### Prerequisites
- **Node.js**: v18+ (tested on v24)
- **FFmpeg & FFprobe**: Installed and available in your system `PATH`
- **Python**: 3.9+ (optional for local AI worker; Google Colab can be used instead)

---

### Installation

1. **Install backend dependencies:**
   ```bash
   cd backend
   npm install
   ```

2. **Install frontend dependencies & build UI:**
   ```bash
   cd ../frontend
   npm install
   npm run build
   ```

---

### Configuration (`.env`)

Copy `.env.example` to `backend/.env` (and root `.env`):
```bash
cp .env.example backend/.env
```

| Variable | Description | Default |
|---|---|---|
| `PORT` | Backend server port | `5000` |
| `MONGODB_URI` | MongoDB Atlas Connection String | *(Empty: falls back to local persistent store)* |
| `JWT_SECRET` | Secret key for JWT session tokens | `super_secret_video_enhancer_jwt_key` |
| `JWT_EXPIRES_IN` | Token duration | `7d` |
| `AI_WORKER_URL` | Python AI Worker endpoint (e.g. Colab ngrok URL) | *(Empty: sets modes to awaiting model integration)* |

> **MongoDB Atlas Support**: When `MONGODB_URI` is provided, Mongoose connects directly to MongoDB Atlas. If omitted or during offline testing, the system automatically uses a local persistent JSON datastore, allowing the entire application to run out of the box with zero setup.

---

### Running the Application

#### Option 1: Unified Production Mode (Recommended)
The backend automatically serves both the API and the compiled frontend:
```bash
node backend/server.js
```
Open your browser at: **`http://localhost:5000`**

#### Option 2: Full Development Mode (Hot Reloading)
In terminal 1 (Backend):
```bash
cd backend
npm run dev
```
In terminal 2 (Frontend):
```bash
cd frontend
npm run dev
```
Open your browser at: **`http://localhost:3000`**

---

### Connecting the AI Super Resolution Worker (Modes 2 & 3)

The application requires no paid GPU APIs or paid GPU instances.

#### Using Free Google Colab (NVIDIA T4 GPU):
1. Open `python-worker/colab_worker_runner.ipynb` in [Google Colab](https://colab.research.google.com).
2. Go to **Runtime > Change runtime type** and select **T4 GPU** (Free).
3. Run the cells to install requirements and start ngrok.
4. Copy the public URL generated (e.g., `https://abc.ngrok-free.app`).
5. Set `AI_WORKER_URL=https://abc.ngrok-free.app` in `backend/.env` (or update backend environment).
6. The web interface will immediately show **Worker Online** and enable live execution for Modes 2 & 3!

#### Running Locally (If CUDA GPU Available):
```bash
cd python-worker
pip install -r requirements.txt
python worker.py
```
Set `AI_WORKER_URL=http://localhost:8000` in `backend/.env`.

---

## Automated Verification Suite

To run the complete automated 11-step end-to-end integration test:
```bash
node test_e2e.js
```

Tests include:
1. System & storage health check (`GET /api/health`)
2. User registration with bcrypt hashing (`POST /api/auth/signup`)
3. User authentication & JWT generation (`POST /api/auth/login`)
4. Protected session verification (`GET /api/auth/me`)
5. Video upload, stream validation & thumbnail extraction (`POST /api/projects`)
6. Mode 1 real pixel enhancement execution via FFmpeg (`POST /api/projects/:id/basic-enhance`)
7. Asynchronous job progress polling to completion (`GET /api/jobs/:jobId`)
8. Mode 2 Normal SR API contract verification (`POST /api/projects/:id/super-resolution`)
9. Mode 3 FlashVSR Streaming SR API contract verification (`POST /api/projects/:id/streaming-super-resolution`)
10. Project renaming (`PATCH /api/projects/:id`)
11. Project deletion & asset cleanup (`DELETE /api/projects/:id`)
