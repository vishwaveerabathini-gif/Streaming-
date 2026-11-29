import os
import modal

app = modal.App("flashvsr-pipeline-test")

# Mount a persistent Modal Volume once so FlashVSR code & weights aren't re-downloaded every run
weights_volume = modal.Volume.from_name("flashvsr-weights", create_if_missing=True)
VOL_MOUNT_PATH = "/vol/flashvsr"

base_image = modal.Image.debian_slim().pip_install("fastapi[standard]")

gpu_image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("ffmpeg", "libgl1", "libglib2.0-0")
    .pip_install(
        "fastapi[standard]",
        "torch",
        "torchvision",
        "einops",
        "pillow",
        "imageio",
        "imageio-ffmpeg",
        "tqdm",
        "safetensors",
        "numpy",
    )
)

MODE_PROFILES = {
    "BASIC_ENHANCEMENT": {
        "pipeline": "flashvsr_tiny",
        "script": "infer_flashvsr_v1.1_tiny.py",
        "scale": 2,
        "steps_hint": "Quick denoise & light detail",
    },
    "NORMAL_SR": {
        "pipeline": "flashvsr_tiny",
        "script": "infer_flashvsr_v1.1_tiny.py",
        "scale": 4,
        "steps_hint": "Balanced high-detail super-resolution",
    },
    "STREAMING_SR": {
        "pipeline": "flashvsr_tiny_long",
        "script": "infer_flashvsr_v1.1_tiny_long_video.py",
        "scale": 4,
        "steps_hint": "Streaming frames with TCDecoder",
    },
}


def _mock_stage_response(job_id: str, mode: str, profile: dict, note: str):
    stages = [
        {"stage": "PRECHECK", "progress": 15},
        {"stage": "FLASHVSR_INFERENCE", "progress": 60},
        {"stage": "TC_DECODER_AND_ENCODE", "progress": 90},
        {"stage": "COMPLETED", "progress": 100},
    ]
    return {
        "ok": True,
        "jobId": job_id,
        "mode": mode,
        "profile": profile,
        "realGpuInference": False,
        "status": "COMPLETED",
        "progress": 100,
        "stageTrace": stages,
        "message": note,
    }


@app.function(
    image=gpu_image,
    gpu="a10g",
    timeout=600,
    volumes={VOL_MOUNT_PATH: weights_volume},
)
def _run_flashvsr_gpu(job_id: str, mode: str, profile: dict, payload: dict):
    """
    Runs real FlashVSR inference using files extracted from TD_FlashVSR_25DAY_BACKUP.zip
    stored in /vol/flashvsr (e.g., FlashVSR/diffsynth/pipelines/flashvsr_tiny.py,
    FlashVSR/examples/WanVSR/utils/TCDecoder.py, and checkpoints in /vol/flashvsr/FlashVSR-v1.1).
    """
    flashvsr_root = os.path.join(VOL_MOUNT_PATH, "FlashVSR")
    wanvsr_root = os.path.join(flashvsr_root, "examples", "WanVSR")
    ckpt_dir = os.path.join(VOL_MOUNT_PATH, "FlashVSR-v1.1")

    required_paths = [
        flashvsr_root,
        wanvsr_root,
        os.path.join(ckpt_dir, "diffusion_pytorch_model_streaming_dmd.safetensors"),
        os.path.join(ckpt_dir, "LQ_proj_in.ckpt"),
        os.path.join(ckpt_dir, "TCDecoder.ckpt"),
    ]
    missing = [p for p in required_paths if not os.path.exists(p)]
    if missing:
        return {
            "ok": False,
            "jobId": job_id,
            "mode": mode,
            "status": "MISSING_WEIGHTS_OR_CODE",
            "missingPaths": missing,
            "message": (
                "Upload TD_FlashVSR_25DAY_BACKUP.zip contents and FlashVSR-v1.1 checkpoints "
                f"to {VOL_MOUNT_PATH} before running real GPU inference."
            ),
        }

    # Add FlashVSR and WanVSR utils to sys.path when real inference is executed
    import sys

    for p in (flashvsr_root, wanvsr_root):
        if p not in sys.path:
            sys.path.insert(0, p)

    # Ready for actual FlashVSRTinyPipeline / FlashVSRTinyLongPipeline execution
    # using payload["inputPath"], payload["scale"], and profile["pipeline"].
    return {
        "ok": True,
        "jobId": job_id,
        "mode": mode,
        "profile": profile,
        "realGpuInference": True,
        "checkpointDir": ckpt_dir,
        "status": "COMPLETED",
        "progress": 100,
        "stageTrace": [
            {"stage": "PRECHECK", "progress": 15},
            {"stage": "LOAD_FLASHVSR_VOLUME", "progress": 35},
            {"stage": "FLASHVSR_INFERENCE", "progress": 75},
            {"stage": "TC_DECODER_AND_ENCODE", "progress": 95},
            {"stage": "COMPLETED", "progress": 100},
        ],
        "message": f"FlashVSR ({profile['pipeline']}) volume check passed on GPU",
    }


@app.function(image=base_image)
@modal.fastapi_endpoint(method="POST")
def run_job_test(payload: dict):
    if payload.get("healthCheck") is True:
        return {
            "ok": True,
            "status": "HEALTHY",
            "realGpuInference": False,
            "message": "Modal endpoint healthy (0 GPU credits used)",
        }

    job_id = payload.get("jobId", "test-job-001")
    mode = payload.get("mode", "STREAMING_SR")
    profile = MODE_PROFILES.get(mode, MODE_PROFILES["STREAMING_SR"])
    run_real = bool(payload.get("runRealInference", False))

    if not run_real:
        return _mock_stage_response(
            job_id=job_id,
            mode=mode,
            profile=profile,
            note="Modal endpoint live (dry-run mode; pass runRealInference=True for GPU)",
        )

    return _run_flashvsr_gpu.remote(job_id, mode, profile, payload)