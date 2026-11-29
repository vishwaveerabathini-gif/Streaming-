import React, { useEffect, useRef, useState } from 'react';
import { projectAPI } from './api/client';

const FASTAPI_BASE = 'http://127.0.0.1:8000';

const parseDims = (resStr, fallbackW = 0, fallbackH = 0) => {
  if (typeof resStr === 'string' && resStr.includes('x')) {
    const [wStr, hStr] = resStr.split('x').map((s) => parseInt(s.trim(), 10));
    if (Number.isFinite(wStr) && Number.isFinite(hStr) && wStr > 0 && hStr > 0) {
      return { width: wStr, height: hStr };
    }
  }
  return { width: fallbackW || 0, height: fallbackH || 0 };
};

const formatClock = (totalSec) => {
  const safe = Math.max(0, Math.round(Number(totalSec) || 0));
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')} (${safe}s)`;
};

export default function LiveCameraStreamPanel({ onSavedToAccount }) {
  const videoRef = useRef(null);
  const enhancedCanvasRef = useRef(null);
  const captureCanvasRef = useRef(null);
  const streamRef = useRef(null);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const rafRef = useRef(null);
  const timerRef = useRef(null);
  const frameTimerRef = useRef(null);
  const busyFrameRef = useRef(false);
  const capturedFramesRef = useRef(0);

  const [phase, setPhase] = useState('IDLE'); // IDLE | STREAMING | PAUSED | ENDED
  const [cameraFacing, setCameraFacing] = useState('user');
  const [enhanceMode, setEnhanceMode] = useState('fast');
  const [pixelScale, setPixelScale] = useState(1.25);
  const [endpointLive, setEndpointLive] = useState(false);
  const [enhancedResText, setEnhancedResText] = useState('—');
  const [processingBackendVideo, setProcessingBackendVideo] = useState(false);
  const [backendDownloadUrl, setBackendDownloadUrl] = useState('');
  const [backendFileName, setBackendFileName] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const [durationSec, setDurationSec] = useState(0);
  const [liveFps, setLiveFps] = useState(24);
  const [resolution, setResolution] = useState({ width: 0, height: 0 });
  const [recordedBlob, setRecordedBlob] = useState(null);
  const [recordedPreviewUrl, setRecordedPreviewUrl] = useState('');
  const [recordedSizeMb, setRecordedSizeMb] = useState('0.00');

  // Summary metrics (no file name)
  const [streamSummary, setStreamSummary] = useState(null);

  const stopFrameLoop = () => {
    if (frameTimerRef.current) {
      clearInterval(frameTimerRef.current);
      frameTimerRef.current = null;
    }
    busyFrameRef.current = false;
  };

  const stopTelemetry = () => {
    stopFrameLoop();
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const stopCameraTracks = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  const clearRecordingData = () => {
    stopTelemetry();
    stopCameraTracks();
    if (recordedPreviewUrl && recordedPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(recordedPreviewUrl);
    }
    chunksRef.current = [];
    capturedFramesRef.current = 0;
    setRecordedBlob(null);
    setRecordedPreviewUrl('');
    setBackendDownloadUrl('');
    setBackendFileName('');
    setRecordedSizeMb('0.00');
    setDurationSec(0);
    setLiveFps(24);
    setEnhancedResText('—');
    setResolution({ width: 0, height: 0 });
    setStreamSummary(null);
    setPhase('IDLE');
  };

  const drawEnhancedDataUrlToCanvas = (dataUrl) => {
    const canvas = enhancedCanvasRef.current;
    if (!canvas || !dataUrl) return;
    const img = new Image();
    img.onload = () => {
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.save();
      if (cameraFacing === 'user') {
        ctx.translate(canvas.width, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      ctx.restore();
    };
    img.src = dataUrl;
  };

  const startLiveEndpointEnhancement = () => {
    stopFrameLoop();
    if (!captureCanvasRef.current) {
      captureCanvasRef.current = document.createElement('canvas');
    }

    frameTimerRef.current = setInterval(async () => {
      if (busyFrameRef.current) return;
      const vid = videoRef.current;
      const capCanvas = captureCanvasRef.current;
      if (!vid || !capCanvas || vid.readyState < 2 || !vid.videoWidth) return;

      busyFrameRef.current = true;
      try {
        const sampleW = Math.min(640, vid.videoWidth);
        const sampleH = Math.round((vid.videoHeight / vid.videoWidth) * sampleW);
        capCanvas.width = sampleW;
        capCanvas.height = sampleH;
        const cctx = capCanvas.getContext('2d');
        if (!cctx) return;
        cctx.drawImage(vid, 0, 0, sampleW, sampleH);
        const jpegBase64 = capCanvas.toDataURL('image/jpeg', 0.72);

        const res = await fetch(`${FASTAPI_BASE}/enhance-frame`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            image_base64: jpegBase64,
            mode: enhanceMode,
            scale: pixelScale,
          }),
        });

        if (!res.ok) {
          setEndpointLive(false);
          return;
        }

        const data = await res.json();
        if (data?.status === 'success' && data?.enhanced_base64) {
          setEndpointLive(true);
          if (data.output_resolution) {
            setEnhancedResText(data.output_resolution);
          }
          drawEnhancedDataUrlToCanvas(data.enhanced_base64);
        }
      } catch {
        setEndpointLive(false);
      } finally {
        busyFrameRef.current = false;
      }
    }, 240);
  };

  const startTelemetry = (videoTrack) => {
    stopTelemetry();

    timerRef.current = setInterval(() => {
      setDurationSec((prev) => prev + 1);
    }, 1000);

    let frameCount = 0;
    let lastTime = performance.now();

    const measure = (now) => {
      const settings = videoTrack?.getSettings ? videoTrack.getSettings() : {};
      if (settings.width && settings.height) {
        setResolution({ width: settings.width, height: settings.height });
      } else if (videoRef.current?.videoWidth && videoRef.current?.videoHeight) {
        setResolution({
          width: videoRef.current.videoWidth,
          height: videoRef.current.videoHeight,
        });
      }

      frameCount += 1;
      capturedFramesRef.current += 1;
      const elapsed = now - lastTime;
      if (elapsed >= 1000) {
        const measuredFps = Math.round((frameCount * 1000) / elapsed);
        setLiveFps(settings.frameRate ? Math.round(settings.frameRate) : measuredFps || 24);
        frameCount = 0;
        lastTime = now;
      }

      rafRef.current = requestAnimationFrame(measure);
    };

    rafRef.current = requestAnimationFrame(measure);
    startLiveEndpointEnhancement();
  };

  const openCameraStream = async (facingMode) => {
    const mediaStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: facingMode },
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 30 },
      },
      audio: true,
    });

    streamRef.current = mediaStream;
    if (videoRef.current) {
      videoRef.current.srcObject = mediaStream;
      await videoRef.current.play().catch(() => {});
    }

    const videoTrack = mediaStream.getVideoTracks()[0];
    startTelemetry(videoTrack);
    return mediaStream;
  };

  const buildInitialSummary = (rawW, rawH, sec, fpsVal) => {
    const safeW = rawW || 640;
    const safeH = rawH || 480;
    const estFrames = Math.max(
      capturedFramesRef.current,
      Math.round((sec || 1) * (fpsVal || 24))
    );
    const estOutW = Math.min(1440, Math.round((safeW * pixelScale) / 2) * 2);
    const estOutH = Math.min(1440, Math.round((safeH * pixelScale) / 2) * 2);

    return {
      rawFrames: estFrames,
      rawTime: formatClock(sec),
      rawWidth: safeW,
      rawHeight: safeH,
      rawPixels: safeW * safeH,
      outFrames: estFrames,
      outTime: formatClock(sec),
      outWidth: estOutW,
      outHeight: estOutH,
      outPixels: estOutW * estOutH,
    };
  };

  const sendRecordedClipToFastapi = async (blobToSend, baseSummary) => {
    if (!blobToSend || blobToSend.size === 0) return null;
    setProcessingBackendVideo(true);
    try {
      const form = new FormData();
      form.append('file', blobToSend, `live_stream_${Date.now()}.webm`);
      form.append('mode', enhanceMode);
      form.append('target_width', String(baseSummary.outWidth));
      form.append('target_height', String(baseSummary.outHeight));

      const res = await fetch(`${FASTAPI_BASE}/enhance`, {
        method: 'POST',
        body: form,
      });
      if (!res.ok) return null;

      const data = await res.json();
      if (data?.status === 'success' && data?.download_url) {
        const fullUrl = `${FASTAPI_BASE}${data.download_url}`;
        const fname = data.download_url.split('/').pop() || `enhanced_stream_${Date.now()}.mp4`;
        setBackendDownloadUrl(fullUrl);
        setBackendFileName(fname);

        const dims = parseDims(
          data.stats?.output_resolution,
          baseSummary.outWidth,
          baseSummary.outHeight
        );
        const finalFrames =
          typeof data.stats?.frames_processed === 'number' && data.stats.frames_processed > 0
            ? data.stats.frames_processed
            : baseSummary.outFrames;

        setEnhancedResText(`${dims.width}x${dims.height}`);
        setStreamSummary((prev) => {
          const current = prev || baseSummary;
          return {
            ...current,
            outFrames: finalFrames,
            outWidth: dims.width,
            outHeight: dims.height,
            outPixels: dims.width * dims.height,
          };
        });

        return { fullUrl, fname };
      }
      return null;
    } catch {
      return null;
    } finally {
      setProcessingBackendVideo(false);
    }
  };

  const createRecorder = (mediaStream) => {
    const preferredMime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : MediaRecorder.isTypeSupported('video/webm')
      ? 'video/webm'
      : '';

    const recorder = preferredMime
      ? new MediaRecorder(mediaStream, { mimeType: preferredMime })
      : new MediaRecorder(mediaStream);

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        chunksRef.current.push(event.data);
        const totalBytes = chunksRef.current.reduce((acc, c) => acc + c.size, 0);
        setRecordedSizeMb((totalBytes / (1024 * 1024)).toFixed(2));
      }
    };

    recorder.onstop = async () => {
      stopTelemetry();
      const mimeType = recorder.mimeType || 'video/webm';
      const finalBlob = new Blob(chunksRef.current, { type: mimeType });
      setRecordedBlob(finalBlob);
      setRecordedSizeMb((finalBlob.size / (1024 * 1024)).toFixed(2));

      const rawW = resolution.width || videoRef.current?.videoWidth || 640;
      const rawH = resolution.height || videoRef.current?.videoHeight || 480;
      const initialSummary = buildInitialSummary(rawW, rawH, durationSec, liveFps);
      setStreamSummary(initialSummary);

      const localUrl = URL.createObjectURL(finalBlob);
      setRecordedPreviewUrl(localUrl);
      stopCameraTracks();
      setPhase('ENDED');

      const backendOut = await sendRecordedClipToFastapi(finalBlob, initialSummary);
      if (backendOut?.fullUrl) {
        setRecordedPreviewUrl(backendOut.fullUrl);
      }
    };

    return recorder;
  };

  const handleStartStreaming = async (facingOverride = cameraFacing) => {
    setErrorMsg('');
    setStatusMsg('');
    setBackendDownloadUrl('');
    setBackendFileName('');
    setStreamSummary(null);
    capturedFramesRef.current = 0;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMsg('Camera access not supported in this browser or context (use localhost or HTTPS).');
      return;
    }

    if (recordedPreviewUrl && recordedPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(recordedPreviewUrl);
    }
    setRecordedPreviewUrl('');
    setRecordedBlob(null);
    setRecordedSizeMb('0.00');
    setDurationSec(0);
    setLiveFps(24);
    chunksRef.current = [];
    stopCameraTracks();

    try {
      const mediaStream = await openCameraStream(facingOverride);
      const recorder = createRecorder(mediaStream);
      recorderRef.current = recorder;
      recorder.start(500);
      setPhase('STREAMING');
    } catch (err) {
      setErrorMsg(`Unable to start ${facingOverride === 'environment' ? 'back' : 'front'} camera: ${err.message}`);
    }
  };

  const handleSwitchCamera = async () => {
    const nextFacing = cameraFacing === 'user' ? 'environment' : 'user';
    setCameraFacing(nextFacing);
    setErrorMsg('');

    if (phase === 'IDLE' || phase === 'ENDED') {
      return;
    }

    try {
      stopTelemetry();
      const oldRecorder = recorderRef.current;
      const wasPaused = phase === 'PAUSED';

      if (oldRecorder && oldRecorder.state !== 'inactive') {
        oldRecorder.onstop = null;
        oldRecorder.stop();
      }
      stopCameraTracks();

      const nextStream = await openCameraStream(nextFacing);
      const nextRecorder = createRecorder(nextStream);
      recorderRef.current = nextRecorder;
      nextRecorder.start(500);

      if (wasPaused) {
        nextRecorder.pause();
        stopTelemetry();
        setPhase('PAUSED');
      } else {
        setPhase('STREAMING');
      }
    } catch (err) {
      setErrorMsg(`Could not switch to ${nextFacing === 'environment' ? 'back' : 'front'} camera: ${err.message}`);
    }
  };

  const handleTogglePause = () => {
    const recorder = recorderRef.current;
    if (!recorder) return;

    if (phase === 'STREAMING' && recorder.state === 'recording') {
      recorder.pause();
      stopTelemetry();
      setPhase('PAUSED');
    } else if (phase === 'PAUSED' && recorder.state === 'paused') {
      recorder.resume();
      const videoTrack = streamRef.current?.getVideoTracks()[0];
      startTelemetry(videoTrack);
      setPhase('STREAMING');
    }
  };

  const handleEndStream = () => {
    const recorder = recorderRef.current;
    stopTelemetry();
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    } else {
      stopCameraTracks();
      const rawW = resolution.width || videoRef.current?.videoWidth || 640;
      const rawH = resolution.height || videoRef.current?.videoHeight || 480;
      setStreamSummary(buildInitialSummary(rawW, rawH, durationSec, liveFps));
      setPhase('ENDED');
    }
  };

  const triggerDownload = () => {
    if (backendDownloadUrl) {
      const a = document.createElement('a');
      a.href = backendDownloadUrl;
      a.download = backendFileName || `enhanced_stream_${Date.now()}.mp4`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      return;
    }
    if (!recordedBlob) return;
    const url = URL.createObjectURL(recordedBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `live_stream_${Date.now()}.webm`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const saveToAccount = async () => {
    if (!recordedBlob) return null;
    setSaving(true);
    setErrorMsg('');
    setStatusMsg('');

    try {
      let fileToUpload = new File(
        [recordedBlob],
        `live_stream_${Date.now()}.webm`,
        { type: recordedBlob.type || 'video/webm' }
      );

      if (backendDownloadUrl) {
        const fetched = await fetch(backendDownloadUrl);
        if (fetched.ok) {
          const mp4Blob = await fetched.blob();
          fileToUpload = new File(
            [mp4Blob],
            backendFileName || `enhanced_stream_${Date.now()}.mp4`,
            { type: 'video/mp4' }
          );
        }
      }

      const projectTitle = `Live Stream (${new Date().toLocaleTimeString()})`;
      const formData = new FormData();
      formData.append('video', fileToUpload);
      formData.append('name', projectTitle);
      formData.append('title', projectTitle);
      formData.append('source', 'LIVE_CAMERA_STREAM');
      formData.append('mode', 'LIVE_STREAM');

      if (typeof projectAPI?.create === 'function') {
        const apiRes = await projectAPI.create(formData);
        const savedData = apiRes?.data?.project || apiRes?.data || { ok: true };
        setStatusMsg('Saved enhanced stream to your account!');
        if (typeof onSavedToAccount === 'function') {
          onSavedToAccount(savedData);
        }
        return savedData;
      }

      const res = await fetch('/api/projects', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || data.message || `HTTP ${res.status}`);
      }
      const savedData = data?.project || data || { ok: true };
      setStatusMsg('Saved enhanced stream to your account!');
      if (typeof onSavedToAccount === 'function') {
        onSavedToAccount(savedData);
      }
      return savedData;
    } catch (err) {
      const serverErr = err?.response?.data?.error || err?.response?.data?.message;
      setErrorMsg(`Save to account failed: ${serverErr || err.message}`);
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleSaveOnly = async () => {
    await saveToAccount();
  };

  const handleBoth = async () => {
    const saved = await saveToAccount();
    if (saved) {
      triggerDownload();
      setStatusMsg('Saved enhanced stream to account and downloaded to device!');
    }
  };

  const handleDeleteRecording = () => {
    clearRecordingData();
    setErrorMsg('');
    setStatusMsg('Recorded stream deleted.');
  };

  useEffect(() => {
    return () => {
      stopTelemetry();
      stopCameraTracks();
      if (recordedPreviewUrl && recordedPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(recordedPreviewUrl);
      }
    };
  }, [recordedPreviewUrl]);

  const formattedDuration = `${String(Math.floor(durationSec / 60)).padStart(2, '0')}:${String(
    durationSec % 60
  ).padStart(2, '0')}`;

  return (
    <div style={{ padding: 16, borderRadius: 12, border: '1px solid #2b3445', background: '#0f1622', color: '#f1f5f9' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, gap: 8, flexWrap: 'wrap' }}>
        <div>
          <h3 style={{ margin: 0 }}>Live Camera Stream (:8000 Pixel Enhanced)</h3>
          <small style={{ color: '#94a3b8' }}>
            Active camera: <strong>{cameraFacing === 'user' ? 'Front Camera' : 'Back Camera'}</strong> • Endpoint:{' '}
            <strong style={{ color: endpointLive ? '#4ade80' : '#facc15' }}>
              {endpointLive ? ':8000 Enhancing Live' : ':8000 Ready / Waiting'}
            </strong>
          </small>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <select
            value={enhanceMode}
            onChange={(e) => setEnhanceMode(e.target.value)}
            style={{ padding: '6px 8px', borderRadius: 8, border: '1px solid #475569', background: '#1e293b', color: '#f8fafc', fontSize: 12 }}
          >
            <option value="fast">fast</option>
            <option value="hq">hq</option>
          </select>

          <select
            value={pixelScale}
            onChange={(e) => setPixelScale(Number(e.target.value))}
            style={{ padding: '6px 8px', borderRadius: 8, border: '1px solid #475569', background: '#1e293b', color: '#f8fafc', fontSize: 12 }}
          >
            <option value={1}>1.0× (Clarity)</option>
            <option value={1.25}>1.25× Pixels</option>
            <option value={1.5}>1.5× Pixels</option>
          </select>

          <button
            type="button"
            onClick={handleSwitchCamera}
            style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid #475569', background: '#1e293b', color: '#f8fafc', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
          >
            Switch Camera
          </button>

          <span
            style={{
              padding: '4px 10px',
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 700,
              background: phase === 'STREAMING' ? '#dc2626' : phase === 'PAUSED' ? '#d97706' : '#334155',
            }}
          >
            {phase}
          </span>
        </div>
      </div>

      <video ref={videoRef} autoPlay playsInline muted style={{ display: 'none' }} />

      <div style={{ position: 'relative', borderRadius: 10, overflow: 'hidden', background: '#000', aspectRatio: '16/9' }}>
        <canvas
          ref={enhancedCanvasRef}
          style={{
            display: phase !== 'ENDED' ? 'block' : 'none',
            width: '100%',
            height: '100%',
            objectFit: 'contain',
          }}
        />

        {phase === 'IDLE' && (
          <div style={{ display: 'flex', height: '100%', alignItems: 'center', justifyContent: 'center', color: '#94a3b8' }}>
            Click &ldquo;Start Streaming&rdquo; to see live pixel-enhanced camera frames via :8000
          </div>
        )}

        {phase === 'ENDED' && !recordedPreviewUrl && (
          <div style={{ display: 'flex', height: '100%', alignItems: 'center', justifyContent: 'center', color: '#94a3b8' }}>
            Stream ended.
          </div>
        )}
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
          gap: 10,
          marginTop: 12,
          padding: 12,
          borderRadius: 8,
          background: '#162032',
        }}
      >
        <div>
          <div style={{ fontSize: 11, color: '#94a3b8' }}>DURATION</div>
          <div style={{ fontSize: 16, fontWeight: 700 }}>{formattedDuration}</div>
        </div>
        <div>
          <div style={{ fontSize: 11, color: '#94a3b8' }}>FPS</div>
          <div style={{ fontSize: 16, fontWeight: 700 }}>{liveFps || 0} FPS</div>
        </div>
        <div>
          <div style={{ fontSize: 11, color: '#94a3b8' }}>CAMERA / ENHANCED</div>
          <div style={{ fontSize: 14, fontWeight: 700 }}>
            {resolution.width && resolution.height ? `${resolution.width}×${resolution.height}` : '—'} → {enhancedResText}
          </div>
        </div>
        <div>
          <div style={{ fontSize: 11, color: '#94a3b8' }}>CAPTURED SIZE</div>
          <div style={{ fontSize: 16, fontWeight: 700 }}>{recordedSizeMb} MB</div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 10, marginTop: 14, flexWrap: 'wrap' }}>
        {(phase === 'IDLE' || phase === 'ENDED') && (
          <button
            type="button"
            onClick={() => handleStartStreaming(cameraFacing)}
            style={{ padding: '10px 18px', borderRadius: 8, border: 0, background: '#16a34a', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
          >
            Start Streaming
          </button>
        )}

        {(phase === 'STREAMING' || phase === 'PAUSED') && (
          <>
            <button
              type="button"
              onClick={handleTogglePause}
              style={{ padding: '10px 18px', borderRadius: 8, border: 0, background: '#eab308', color: '#0f172a', fontWeight: 700, cursor: 'pointer' }}
            >
              {phase === 'PAUSED' ? 'Resume Stream' : 'Pause Stream'}
            </button>
            <button
              type="button"
              onClick={handleEndStream}
              style={{ padding: '10px 18px', borderRadius: 8, border: 0, background: '#dc2626', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
            >
              End Stream
            </button>
          </>
        )}
      </div>

      {phase === 'ENDED' && recordedBlob && (
        <div style={{ marginTop: 16, padding: 14, borderRadius: 10, border: '1px solid #334155', background: '#131c2c' }}>
          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 10, color: '#4ade80' }}>
            {processingBackendVideo
              ? 'Processing recorded stream via :8000/enhance...'
              : 'Updated Enhanced Stream Output'}
          </div>

          {recordedPreviewUrl && (
            <video
              src={recordedPreviewUrl}
              controls
              playsInline
              style={{ width: '100%', maxHeight: 360, borderRadius: 8, background: '#000', marginBottom: 12 }}
            />
          )}

          {/* 1. Original / Captured Stream Details (No File Name) */}
          {streamSummary && (
            <div style={{ marginBottom: 12, display: 'grid', gap: 10 }}>
              <div style={{ padding: 10, borderRadius: 8, border: '1px solid #263349', background: '#0e1624' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', marginBottom: 8, textTransform: 'uppercase' }}>
                  Captured Stream Details
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8, fontSize: 12 }}>
                  <div>
                    <div style={{ color: '#94a3b8', fontSize: 10 }}>FRAMES</div>
                    <div style={{ fontWeight: 700 }}>{streamSummary.rawFrames.toLocaleString()}</div>
                  </div>
                  <div>
                    <div style={{ color: '#94a3b8', fontSize: 10 }}>TIME</div>
                    <div style={{ fontWeight: 700 }}>{streamSummary.rawTime}</div>
                  </div>
                  <div>
                    <div style={{ color: '#94a3b8', fontSize: 10 }}>RESOLUTION</div>
                    <div style={{ fontWeight: 700 }}>{streamSummary.rawWidth} × {streamSummary.rawHeight}</div>
                  </div>
                  <div>
                    <div style={{ color: '#94a3b8', fontSize: 10 }}>PIXELS</div>
                    <div style={{ fontWeight: 700 }}>{streamSummary.rawPixels.toLocaleString()} px</div>
                  </div>
                </div>
              </div>

              {/* 2. High-Resolution / Enhanced Details Below (No File Name) */}
              <div style={{ padding: 10, borderRadius: 8, border: '1px solid #166534', background: '#0b2217' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#4ade80', marginBottom: 8, textTransform: 'uppercase' }}>
                  High-Resolution Enhanced Details (+{(streamSummary.outPixels - streamSummary.rawPixels).toLocaleString()} px)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8, fontSize: 12 }}>
                  <div>
                    <div style={{ color: '#86efac', fontSize: 10 }}>FRAMES</div>
                    <div style={{ fontWeight: 700 }}>{streamSummary.outFrames.toLocaleString()}</div>
                  </div>
                  <div>
                    <div style={{ color: '#86efac', fontSize: 10 }}>TIME</div>
                    <div style={{ fontWeight: 700 }}>{streamSummary.outTime}</div>
                  </div>
                  <div>
                    <div style={{ color: '#86efac', fontSize: 10 }}>RESOLUTION</div>
                    <div style={{ fontWeight: 700 }}>{streamSummary.outWidth} × {streamSummary.outHeight}</div>
                  </div>
                  <div>
                    <div style={{ color: '#86efac', fontSize: 10 }}>PIXELS</div>
                    <div style={{ fontWeight: 700 }}>{streamSummary.outPixels.toLocaleString()} px</div>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={handleSaveOnly}
              disabled={saving || processingBackendVideo}
              style={{ padding: '9px 14px', borderRadius: 8, border: '1px solid #475569', background: '#1e293b', color: '#fff', fontWeight: 600, cursor: 'pointer' }}
            >
              {saving ? 'Saving...' : 'Only Save'}
            </button>

            <button
              type="button"
              onClick={handleBoth}
              disabled={saving || processingBackendVideo}
              style={{ padding: '9px 14px', borderRadius: 8, border: 0, background: '#16a34a', color: '#052e16', fontWeight: 700, cursor: 'pointer' }}
            >
              {saving ? 'Processing...' : 'Save & Download'}
            </button>

            <button
              type="button"
              onClick={triggerDownload}
              disabled={saving || processingBackendVideo}
              style={{ padding: '9px 14px', borderRadius: 8, border: 0, background: '#f8fafc', color: '#0f172a', fontWeight: 700, cursor: 'pointer' }}
            >
              Download
            </button>

            <button
              type="button"
              onClick={handleDeleteRecording}
              disabled={saving || processingBackendVideo}
              style={{ padding: '9px 14px', borderRadius: 8, border: 0, background: '#b91c1c', color: '#fff', fontWeight: 600, cursor: 'pointer' }}
            >
              Delete
            </button>
          </div>
        </div>
      )}

      {statusMsg && <div style={{ marginTop: 10, color: '#4ade80', fontSize: 13 }}>{statusMsg}</div>}
      {errorMsg && <div style={{ marginTop: 10, color: '#f87171', fontSize: 13 }}>{errorMsg}</div>}
    </div>
  );
}