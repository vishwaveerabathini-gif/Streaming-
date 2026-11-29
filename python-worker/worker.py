"""
FastAPI AI Video Super Resolution Worker
Can run locally, in Google Colab (free T4), or on Kaggle GPU sessions.
"""

import os
import sys
from fastapi import FastAPI, HTTPException, BackgroundTasks
from pydantic import BaseModel, Field
from typing import Optional
from engines.memory_manager import memory_manager
from engines.flashvsr_stream import FlashVSRStreamingPipeline
from engines.normal_sr import NormalSREngine

app = FastAPI(
    title="AI Video Super Resolution Inference Worker",
    description="FlashVSR Causal Temporal Streaming & Normal Super Resolution Worker",
    version="1.0.0"
)

class NormalSRRequest(BaseModel):
    jobId: str
    inputPath: str
    outputPath: str
    scale: int = Field(2, ge=1, le=4)
    model: str = "FlashVSR-Compact-2x"
    chunkSize: int = Field(8, ge=2, le=32)

class StreamingSRRequest(BaseModel):
    jobId: str
    inputPath: str
    outputPath: str
    scale: int = Field(2, ge=1, le=4)
    chunkSize: int = Field(6, ge=2, le=16)
    temporalContext: int = Field(3, ge=1, le=8)
    kvCacheEnabled: bool = True
    blockSparseAttention: bool = True

@app.get("/")
@app.get("/health")
def health_check():
    stats = memory_manager.get_memory_stats()
    return {
        "status": "online",
        "service": "FlashVSR AI Video Super Resolution Worker",
        "version": "1.0.0",
        "memory": stats,
        "capabilities": {
            "normal_sr": True,
            "streaming_flashvsr": True,
            "supported_scales": [2, 4],
            "max_duration_seconds": 30
        }
    }

@app.get("/api/worker-status")
def worker_status():
    return health_check()

@app.post("/api/process/normal-sr")
def process_normal_sr(req: NormalSRRequest):
    if not os.path.exists(req.inputPath):
        raise HTTPException(status_code=404, detail=f"Input file not found: {req.inputPath}")

    try:
        engine = NormalSREngine(model_name=req.model, scale=req.scale)
        result = engine.process_video(
            input_video_path=req.inputPath,
            output_video_path=req.outputPath,
            chunk_size=req.chunkSize
        )
        return {
            "success": True,
            "jobId": req.jobId,
            "mode": "NORMAL_SR",
            "result": result
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/process/streaming-sr")
def process_streaming_sr(req: StreamingSRRequest):
    if not os.path.exists(req.inputPath):
        raise HTTPException(status_code=404, detail=f"Input file not found: {req.inputPath}")

    try:
        pipeline = FlashVSRStreamingPipeline(
            scale=req.scale,
            temporal_context=req.temporalContext
        )
        result = pipeline.process_video_stream(
            input_video_path=req.inputPath,
            output_video_path=req.outputPath,
            chunk_size=req.chunkSize
        )
        return {
            "success": True,
            "jobId": req.jobId,
            "mode": "STREAMING_SR",
            "result": result
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

if __name__ == "__main__":
    import uvicorn
    port = int(os.environ.get("PORT", 8000))
    print(f"Starting FlashVSR AI Worker on port {port}...")
    uvicorn.run("worker:app", host="0.0.0.0", port=port, reload=False)
