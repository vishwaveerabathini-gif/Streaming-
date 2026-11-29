"""
GPU and System Memory Manager
Monitors VRAM, calculates adaptive chunk sizing, and enforces memory safety budgets.
"""

import gc
import psutil
try:
    import torch
    TORCH_AVAILABLE = True
except ImportError:
    TORCH_AVAILABLE = False


class MemoryManager:
    def __init__(self, target_vram_ratio: float = 0.75):
        """
        :param target_vram_ratio: Maximum fraction of free VRAM allowed for intermediate activations
        """
        self.target_vram_ratio = target_vram_ratio

    def get_memory_stats(self) -> dict:
        """Returns comprehensive stats for CUDA VRAM and System RAM"""
        stats = {
            "cuda_available": False,
            "device_name": "CPU",
            "vram_total_mb": 0,
            "vram_used_mb": 0,
            "vram_free_mb": 0,
            "ram_total_mb": round(psutil.virtual_memory().total / (1024 * 1024)),
            "ram_used_mb": round(psutil.virtual_memory().used / (1024 * 1024)),
            "ram_percent": psutil.virtual_memory().percent
        }

        if TORCH_AVAILABLE and torch.cuda.is_available():
            device = torch.cuda.current_device()
            props = torch.cuda.get_device_properties(device)
            total_b = props.total_memory
            reserved_b = torch.cuda.memory_reserved(device)
            allocated_b = torch.cuda.memory_allocated(device)
            free_b = total_b - reserved_b

            stats.update({
                "cuda_available": True,
                "device_name": props.name,
                "vram_total_mb": round(total_b / (1024 * 1024)),
                "vram_used_mb": round(allocated_b / (1024 * 1024)),
                "vram_free_mb": round(free_b / (1024 * 1024)),
                "compute_capability": f"{props.major}.{props.minor}"
            })

        return stats

    def calculate_adaptive_chunk_size(
        self,
        width: int,
        height: int,
        scale: int = 2,
        base_chunk_size: int = 6,
        feature_dim: int = 64
    ) -> int:
        """
        Calculates optimal frame chunk size so activations fit safely in free memory.
        FlashVSR paper baseline: chunk sizes typically 4 to 8 frames.
        """
        stats = self.get_memory_stats()
        free_mb = stats["vram_free_mb"] if stats["cuda_available"] else 2048

        # Bytes per frame: output resolution * feature dimension * fp16 (2 bytes)
        out_w = width * scale
        out_h = height * scale
        bytes_per_frame = out_w * out_h * feature_dim * 2
        mb_per_frame = bytes_per_frame / (1024 * 1024)

        if mb_per_frame <= 0:
            return base_chunk_size

        usable_mb = free_mb * self.target_vram_ratio
        calculated_chunk = int(usable_mb / (mb_per_frame * 3)) # 3x safety multiplier for attention buffers

        # Clamp between 2 frames and 12 frames
        safe_chunk = max(2, min(12, calculated_chunk if calculated_chunk > 0 else base_chunk_size))
        return safe_chunk

    def clear_cache(self):
        """Forces garbage collection and empties GPU cache"""
        gc.collect()
        if TORCH_AVAILABLE and torch.cuda.is_available():
            torch.cuda.empty_cache()


memory_manager = MemoryManager()
