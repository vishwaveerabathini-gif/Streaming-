# Python AI Video Super Resolution Worker (FlashVSR Baseline)

Standalone Python inference worker implementing:
1. **Mode 2: Normal AI Video Super Resolution**
   - Memory-controlled chunk processing
   - 2x and 4x upscaling profiles
   - Bounded GPU VRAM usage

2. **Mode 3: Streaming AI Video Super Resolution**
   - FlashVSR causal temporal attention
   - Dynamic Temporal KV Cache management
   - Locality-constrained cross attention
   - Sequential frame chunk streaming to output container

## Free Cloud Deployment (Google Colab / Kaggle)

1. Open `colab_worker_runner.ipynb` in [Google Colab](https://colab.research.google.com).
2. Select Runtime > Change runtime type > **T4 GPU** (Free).
3. Run the cells to install requirements and start ngrok / localtunnel.
4. Copy the public URL generated (e.g., `https://abc-123.ngrok-free.app`).
5. Paste it in your backend `.env`:
   ```bash
   AI_WORKER_URL=https://abc-123.ngrok-free.app
   ```
6. The Express backend and web UI will automatically detect the worker as **ONLINE** and enable live processing for Modes 2 & 3!

## Local Run (If CUDA GPU Available)

```bash
cd python-worker
pip install -r requirements.txt
python worker.py
```
Worker starts on port `8000`. Set `AI_WORKER_URL=http://localhost:8000` in `backend/.env`.
