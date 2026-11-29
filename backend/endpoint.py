import base64
import os
import shutil
import subprocess
import time
import cv2
import numpy as np
from fastapi import FastAPI, File, Form, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel

app = FastAPI(title="Lightweight Streaming VSR Endpoint")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

UPLOAD_DIR = "temp_uploads"
OUTPUT_DIR = "temp_outputs"
MAX_DIM = 1440
os.makedirs(UPLOAD_DIR, exist_ok=True)
os.makedirs(OUTPUT_DIR, exist_ok=True)


class FrameEnhanceRequest(BaseModel):
    image_base64: str
    mode: str = "fast"
    scale: float = 1.25


def enhance_frame_pixels(frame: np.ndarray, mode: str = "fast", scale: float = 1.25) -> np.ndarray:
    h, w = frame.shape[:2]
    safe_scale = max(1.0, min(float(scale or 1.0), 2.0))
    out_w = min(MAX_DIM, int(round(w * safe_scale)))
    out_h = min(MAX_DIM, int(round(h * safe_scale)))
    out_w += out_w % 2
    out_h += out_h % 2

    if (out_w, out_h) != (w, h):
        interp = cv2.INTER_CUBIC if mode == "hq" else cv2.INTER_LINEAR
        resized = cv2.resize(frame, (out_w, out_h), interpolation=interp)
    else:
        resized = frame

    # Edge-preserving clarity enhancement for lightweight laptop execution
    blurred = cv2.GaussianBlur(resized, (0, 0), sigmaX=1.0)
    sharpen_weight = 0.45 if mode == "hq" else 0.25
    sharpened = cv2.addWeighted(resized, 1.0 + sharpen_weight, blurred, -sharpen_weight, 0)

    if mode == "hq":
        return cv2.bilateralFilter(sharpened, d=5, sigmaColor=35, sigmaSpace=35)
    return sharpened


def mux_audio_and_web_encode(
    enhanced_video_path: str,
    original_input_path: str,
    final_output_path: str,
) -> str:
    """Mux original audio track and encode browser-compatible MP4 if ffmpeg is available."""
    ffmpeg_bin = shutil.which("ffmpeg")
    if not ffmpeg_bin:
        shutil.move(enhanced_video_path, final_output_path)
        return final_output_path

    # Try H.264 + AAC + faststart first
    cmd_h264 = [
        ffmpeg_bin,
        "-y",
        "-i",
        enhanced_video_path,
        "-i",
        original_input_path,
        "-map",
        "0:v:0",
        "-map",
        "1:a:0?",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "20",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-movflags",
        "+faststart",
        final_output_path,
    ]

    try:
        subprocess.run(cmd_h264, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if os.path.exists(enhanced_video_path):
            os.remove(enhanced_video_path)
        return final_output_path
    except Exception:
        pass

    # Fallback: copy video stream + copy/transcode audio if available
    cmd_copy = [
        ffmpeg_bin,
        "-y",
        "-i",
        enhanced_video_path,
        "-i",
        original_input_path,
        "-map",
        "0:v:0",
        "-map",
        "1:a:0?",
        "-c:v",
        "copy",
        "-c:a",
        "aac",
        "-movflags",
        "+faststart",
        final_output_path,
    ]

    try:
        subprocess.run(cmd_copy, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if os.path.exists(enhanced_video_path):
            os.remove(enhanced_video_path)
        return final_output_path
    except Exception:
        shutil.move(enhanced_video_path, final_output_path)
        return final_output_path


def process_video_lightweight(
    input_path: str,
    output_path: str,
    mode: str = "fast",
    target_width: int = 0,
    target_height: int = 0,
):
    cap = cv2.VideoCapture(input_path)
    fps = cap.get(cv2.CAP_PROP_FPS) or 24.0
    if fps <= 1 or fps > 120:
        fps = 24.0
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)) or 1280
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT)) or 720

    if target_width > 0 and target_height > 0:
        out_w, out_h = min(MAX_DIM, int(target_width)), min(MAX_DIM, int(target_height))
        scale_factor = max(1.0, out_w / max(1, width))
    else:
        scale_factor = 1.5 if mode == "hq" else 1.25
        out_w = min(MAX_DIM, int(round(width * scale_factor)))
        out_h = min(MAX_DIM, int(round(height * scale_factor)))

    out_w += out_w % 2
    out_h += out_h % 2

    raw_temp_path = f"{output_path}.raw.mp4"
    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    out = cv2.VideoWriter(raw_temp_path, fourcc, fps, (out_w, out_h))

    frame_count = 0
    start_time = time.time()

    while True:
        ret, frame = cap.read()
        if not ret:
            break

        enhanced = enhance_frame_pixels(frame, mode=mode, scale=scale_factor)
        if enhanced.shape[1] != out_w or enhanced.shape[0] != out_h:
            enhanced = cv2.resize(enhanced, (out_w, out_h), interpolation=cv2.INTER_CUBIC)

        out.write(enhanced)
        frame_count += 1

    cap.release()
    out.release()

    mux_audio_and_web_encode(raw_temp_path, input_path, output_path)

    elapsed = round(time.time() - start_time, 2)
    avg_fps = round(frame_count / elapsed, 2) if elapsed > 0 else 0.0
    return {
        "frames_processed": frame_count,
        "processing_time_sec": elapsed,
        "approx_fps": avg_fps,
        "output_resolution": f"{out_w}x{out_h}",
    }


@app.post("/enhance-frame")
async def enhance_single_frame(payload: FrameEnhanceRequest):
    raw_b64 = payload.image_base64.split(",")[-1]
    img_bytes = base64.b64decode(raw_b64)
    np_arr = np.frombuffer(img_bytes, np.uint8)
    frame = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)
    if frame is None:
        return {"status": "error", "message": "Invalid frame"}

    enhanced = enhance_frame_pixels(frame, mode=payload.mode, scale=payload.scale)
    ok, encoded = cv2.imencode(".jpg", enhanced, [int(cv2.IMWRITE_JPEG_QUALITY), 88])
    if not ok:
        return {"status": "error", "message": "Encode failed"}

    out_b64 = base64.b64encode(encoded.tobytes()).decode("utf-8")
    h, w = enhanced.shape[:2]
    return {
        "status": "success",
        "enhanced_base64": f"data:image/jpeg;base64,{out_b64}",
        "output_resolution": f"{w}x{h}",
    }


@app.post("/enhance")
async def enhance_video(
    file: UploadFile = File(...),
    mode: str = Form("fast"),
    target_width: int = Form(0),
    target_height: int = Form(0),
):
    safe_name = os.path.basename(file.filename or "input.mp4")
    if not safe_name.lower().endswith((".mp4", ".mov", ".webm", ".mkv", ".avi")):
        safe_name = f"{safe_name}.mp4"

    input_path = os.path.join(UPLOAD_DIR, safe_name)
    base_no_ext = os.path.splitext(safe_name)[0]
    output_filename = f"enhanced_{int(time.time())}_{base_no_ext}.mp4"
    output_path = os.path.join(OUTPUT_DIR, output_filename)

    with open(input_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    stats = process_video_lightweight(
        input_path,
        output_path,
        mode=mode,
        target_width=target_width,
        target_height=target_height,
    )

    return {
        "status": "success",
        "mode": mode,
        "stats": stats,
        "download_url": f"/download/{output_filename}",
    }


@app.get("/download/{filename}")
async def download_video(filename: str):
    file_path = os.path.join(OUTPUT_DIR, os.path.basename(filename))
    return FileResponse(path=file_path, media_type="video/mp4", filename=filename)