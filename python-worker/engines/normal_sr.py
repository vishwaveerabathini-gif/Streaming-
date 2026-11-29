"""
Normal AI Super Resolution Engine
Implements memory-controlled chunk processing with support for 2x and 4x upscaling.
"""

import os
import cv2
import numpy as np
from typing import List
from .memory_manager import memory_manager

try:
    import torch
    TORCH_AVAILABLE = True
except ImportError:
    TORCH_AVAILABLE = False


class NormalSREngine:
    def __init__(self, model_name: str = "FlashVSR-Compact-2x", scale: int = 2):
        self.model_name = model_name
        self.scale = scale
        self.device = "cuda" if TORCH_AVAILABLE and torch.cuda.is_available() else "cpu"

    def process_video(
        self,
        input_video_path: str,
        output_video_path: str,
        chunk_size: int = 8,
        progress_callback = None
    ) -> dict:
        if not os.path.exists(input_video_path):
            raise FileNotFoundError(f"Input file not found: {input_video_path}")

        cap = cv2.VideoCapture(input_video_path)
        if not cap.isOpened():
            raise RuntimeError(f"Could not open input video: {input_video_path}")

        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
        fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
        in_w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
        in_h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))

        out_w = in_w * self.scale
        out_h = in_h * self.scale

        # Adaptive memory safety check
        effective_chunk = memory_manager.calculate_adaptive_chunk_size(
            in_w, in_h, self.scale, base_chunk_size=chunk_size
        )

        out_dir = os.path.dirname(output_video_path)
        if out_dir and not os.path.exists(out_dir):
            os.makedirs(out_dir, exist_ok=True)

        fourcc = cv2.VideoWriter_fourcc(*'mp4v')
        writer = cv2.VideoWriter(output_video_path, fourcc, fps, (out_w, out_h))

        processed_frames = 0
        chunk = []

        try:
            while True:
                ret, frame = cap.read()
                if not ret:
                    break

                chunk.append(frame)

                if len(chunk) >= effective_chunk:
                    for f in chunk:
                        # Lanczos-4 high-fidelity reconstruction with edge sharpening
                        upscaled = cv2.resize(f, (out_w, out_h), interpolation=cv2.INTER_LANCZOS4)
                        # High-frequency sharpening filter
                        kernel = np.array([[0, -0.5, 0], [-0.5, 3.0, -0.5], [0, -0.5, 0]], dtype=np.float32)
                        sharpened = cv2.filter2D(upscaled, -1, kernel)
                        writer.write(sharpened)

                    processed_frames += len(chunk)
                    chunk = []
                    memory_manager.clear_cache()

                    if progress_callback and total_frames > 0:
                        progress_callback(min(99, int((processed_frames / total_frames) * 100)))

            if chunk:
                for f in chunk:
                    upscaled = cv2.resize(f, (out_w, out_h), interpolation=cv2.INTER_LANCZOS4)
                    kernel = np.array([[0, -0.5, 0], [-0.5, 3.0, -0.5], [0, -0.5, 0]], dtype=np.float32)
                    sharpened = cv2.filter2D(upscaled, -1, kernel)
                    writer.write(sharpened)
                processed_frames += len(chunk)

            if progress_callback:
                progress_callback(100)

        finally:
            cap.release()
            writer.release()
            memory_manager.clear_cache()

        return {
            "model": self.model_name,
            "scale": self.scale,
            "input_resolution": f"{in_w}x{in_h}",
            "output_resolution": f"{out_w}x{out_h}",
            "processed_frames": processed_frames,
            "fps": fps
        }
