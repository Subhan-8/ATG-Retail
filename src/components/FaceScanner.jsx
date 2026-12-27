import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as faceapi from '@vladmandic/face-api';
import './FaceScanner.css';

// Singleton model loader so models are only loaded once per app session.
let modelsLoadPromise = null;

export function preloadFaceModels() {
  if (!modelsLoadPromise) {
    modelsLoadPromise = (async () => {
      const modelPath = './models';
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(modelPath),
        faceapi.nets.faceLandmark68TinyNet.loadFromUri(modelPath),
        faceapi.nets.faceRecognitionNet.loadFromUri(modelPath),
      ]);
    })().catch((err) => {
      modelsLoadPromise = null;
      throw err;
    });
  }
  return modelsLoadPromise;
}

const DETECTOR_OPTIONS = new faceapi.TinyFaceDetectorOptions({
  inputSize: 160,
  scoreThreshold: 0.4,
});

// Eye Aspect Ratio (EAR) using 6 landmarks of an eye:
// p0 (outer), p1 (upper1), p2 (upper2), p3 (inner), p4 (lower2), p5 (lower1)
function computeEAR(eyePoints) {
  if (!eyePoints || eyePoints.length < 6) return 1;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const v1 = dist(eyePoints[1], eyePoints[5]);
  const v2 = dist(eyePoints[2], eyePoints[4]);
  const h = dist(eyePoints[0], eyePoints[3]);
  if (h === 0) return 1;
  return (v1 + v2) / (2.0 * h);
}

const ENROLL_PROMPTS = [
  'Look straight at the camera',
  'Turn your head slightly left',
  'Turn your head slightly right',
];

const ENROLL_SAMPLES_REQUIRED = 3;

/**
 * Reusable webcam face scanner for both Admin enrollment and Login (with blink liveness).
 *
 * Props:
 * - mode: 'login' | 'enroll'
 * - onCaptureComplete: (descriptors: number[][]) => void   (enroll mode)
 * - onMatchDescriptor: (descriptor: number[]) => void      (login mode)
 * - onCancel: () => void
 * - targetLabel?: string                                   (e.g. username during enroll)
 * - externalError?: string                                 (error returned from server matching)
 * - resetKey?: number                                      (increment to retry scanning in login mode)
 */
function FaceScanner({
  mode = 'login',
  onCaptureComplete,
  onMatchDescriptor,
  onCancel,
  targetLabel = '',
  externalError = '',
  resetKey = 0,
  cancelLabel = 'Use Password Instead',
}) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const scanTimerRef = useRef(null);
  const isMountedRef = useRef(true);
  const busyRef = useRef(false);
  const onCaptureCompleteRef = useRef(onCaptureComplete);
  const onMatchDescriptorRef = useRef(onMatchDescriptor);

  useEffect(() => {
    onCaptureCompleteRef.current = onCaptureComplete;
  }, [onCaptureComplete]);

  useEffect(() => {
    onMatchDescriptorRef.current = onMatchDescriptor;
  }, [onMatchDescriptor]);

  // Enroll refs
  const capturedRef = useRef([]);
  const lastCaptureAtRef = useRef(0);
  const frameErrorCountRef = useRef(0);

  // Blink liveness refs (login mode)
  const baselineEARRef = useRef([]);
  const sawEyesClosedAtRef = useRef(0);
  const livenessDoneRef = useRef(false);

  const [modelsReady, setModelsReady] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameras, setCameras] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [status, setStatus] = useState('Loading face recognition models...');
  const [statusKind, setStatusKind] = useState('info'); // 'info' | 'active' | 'success' | 'error'
  const [error, setError] = useState('');
  const [progress, setProgress] = useState(0); // 0..3 for enroll, 0..2 for login steps

  const stopCamera = useCallback(() => {
    if (scanTimerRef.current) {
      clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try { t.stop(); } catch (_) {}
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
  }, []);

  const startCamera = useCallback(async (deviceId) => {
    stopCamera();
    setError('');
    setStatus('Starting camera...');
    setStatusKind('info');

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setError('Camera API is not available on this system.');
      setStatusKind('error');
      return;
    }

    try {
      const videoConstraint = deviceId
        ? { deviceId: { exact: deviceId }, width: { ideal: 480 }, height: { ideal: 360 } }
        : { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 360 } };

      const stream = await navigator.mediaDevices.getUserMedia({
        video: videoConstraint,
        audio: false,
      });

      if (!isMountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      // Refresh device list after permission is granted so labels appear
      try {
        const allDevices = await navigator.mediaDevices.enumerateDevices();
        const videoDevices = allDevices.filter((d) => d.kind === 'videoinput');
        setCameras(videoDevices);
        if (!deviceId && videoDevices.length > 0) {
          const activeTrack = stream.getVideoTracks()[0];
          const activeId = activeTrack?.getSettings?.().deviceId || videoDevices[0].deviceId;
          setSelectedDeviceId(activeId);
        }
      } catch (_) {}

      setCameraReady(true);
    } catch (err) {
      console.error('[FACE] Camera start error:', err);
      if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        setError('No camera found. Connect a USB webcam or enable the built-in camera.');
      } else if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        setError('Camera permission denied. Allow camera access in Windows Settings and try again.');
      } else if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
        setError('Camera is already in use by another app. Close it and try again.');
      } else {
        setError(`Could not open camera: ${err.message || err}`);
      }
      setStatusKind('error');
    }
  }, [stopCamera]);

  // Reset scan state when mode or resetKey changes
  useEffect(() => {
    capturedRef.current = [];
    lastCaptureAtRef.current = 0;
    baselineEARRef.current = [];
    sawEyesClosedAtRef.current = 0;
    livenessDoneRef.current = false;
    setProgress(0);
    setError('');
    if (modelsReady && cameraReady) {
      setStatus(
        mode === 'enroll'
          ? `Sample 1/${ENROLL_SAMPLES_REQUIRED}: ${ENROLL_PROMPTS[0]}`
          : 'Blink once to log in'
      );
      setStatusKind('info');
    }
  }, [mode, resetKey, modelsReady, cameraReady]);

  // Start camera and load models IN PARALLEL so camera preview opens immediately
  useEffect(() => {
    isMountedRef.current = true;
    let cancelled = false;

    // Open camera right away without waiting for model files
    startCamera('');

    preloadFaceModels()
      .then(() => {
        if (cancelled || !isMountedRef.current) return;
        setModelsReady(true);
      })
      .catch((err) => {
        if (cancelled || !isMountedRef.current) return;
        console.error('[FACE] Model load error:', err);
        setError('Failed to load face recognition models. Please restart the app.');
        setStatusKind('error');
      });

    return () => {
      cancelled = true;
      isMountedRef.current = false;
      stopCamera();
    };
  }, [startCamera, stopCamera]);

  // Main detection loop
  useEffect(() => {
    if (!modelsReady || !cameraReady) return;

    if (scanTimerRef.current) {
      clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }

    // Login mode polls fast (70ms) with lightweight landmark-only detection so blinks
    // are never missed; enroll mode polls at 220ms because it extracts descriptors each step.
    const intervalMs = mode === 'login' ? 70 : 220;

    scanTimerRef.current = setInterval(async () => {
      const video = videoRef.current;
      if (busyRef.current || !video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;
      if (mode === 'login' && livenessDoneRef.current) return;
      if (mode === 'enroll' && capturedRef.current.length >= ENROLL_SAMPLES_REQUIRED) return;

      busyRef.current = true;
      try {
        if (mode === 'enroll') {
          const detections = await faceapi
            .detectAllFaces(video, DETECTOR_OPTIONS)
            .withFaceLandmarks(true)
            .withFaceDescriptors();

          if (!isMountedRef.current) return;
          frameErrorCountRef.current = 0;

          if (detections.length === 0) {
            setStatus('No face detected — look at the camera');
            setStatusKind('info');
            return;
          }
          if (detections.length > 1) {
            setStatus('Only one person should be in front of the camera');
            setStatusKind('error');
            return;
          }

          const det = detections[0];
          const box = det.detection.box;
          const minFaceWidth = video.videoWidth * 0.15;
          if (box.width < minFaceWidth) {
            setStatus('Move closer to the camera');
            setStatusKind('info');
            return;
          }

          const now = Date.now();
          const count = capturedRef.current.length;
          if (lastCaptureAtRef.current > 0 && now - lastCaptureAtRef.current < 1000) {
            setStatus(`Sample ${count + 1}/${ENROLL_SAMPLES_REQUIRED}: ${ENROLL_PROMPTS[count] || 'Hold still...'}`);
            setStatusKind('active');
            return;
          }

          capturedRef.current.push(Array.from(det.descriptor));
          lastCaptureAtRef.current = now;
          const newCount = capturedRef.current.length;
          setProgress(newCount);

          if (newCount >= ENROLL_SAMPLES_REQUIRED) {
            setStatus('Face scan complete! Saving...');
            setStatusKind('success');
            if (onCaptureCompleteRef.current) {
              onCaptureCompleteRef.current(capturedRef.current);
            }
          } else {
            setStatus(`Captured ${newCount}/${ENROLL_SAMPLES_REQUIRED}! Now: ${ENROLL_PROMPTS[newCount]}`);
            setStatusKind('success');
          }
        } else {
          // LOGIN MODE: Fast landmark-only blink check (no heavy descriptor until blink completes!)
          const fastDet = await faceapi
            .detectSingleFace(video, DETECTOR_OPTIONS)
            .withFaceLandmarks(true);

          if (!isMountedRef.current) return;
          frameErrorCountRef.current = 0;

          if (!fastDet) {
            setStatus('Position your face inside the circle');
            setStatusKind('info');
            return;
          }

          const box = fastDet.detection.box;
          const minFaceWidth = video.videoWidth * 0.14;
          if (box.width < minFaceWidth) {
            setStatus('Move a little closer to the camera');
            setStatusKind('info');
            return;
          }

          const landmarks = fastDet.landmarks;
          const leftEAR = computeEAR(landmarks.getLeftEye());
          const rightEAR = computeEAR(landmarks.getRightEye());
          const avgEAR = (leftEAR + rightEAR) / 2;

          // Build a fast 2-frame baseline of open eyes
          if (baselineEARRef.current.length < 2) {
            baselineEARRef.current.push(avgEAR);
            setProgress(1);
            setStatus('Blink once to log in...');
            setStatusKind('active');
            return;
          }

          const maxOpen = Math.max(...baselineEARRef.current);
          // Sensitive threshold so natural quick blinks (even with glasses) trigger reliably
          const blinkThreshold = Math.min(0.25, maxOpen * 0.85);

          if (!sawEyesClosedAtRef.current) {
            // Keep tracking peak open-eye ratio
            if (avgEAR > maxOpen) {
              baselineEARRef.current.push(avgEAR);
              if (baselineEARRef.current.length > 6) baselineEARRef.current.shift();
            }

            if (avgEAR < blinkThreshold) {
              sawEyesClosedAtRef.current = Date.now();
              setStatus('Blink detected — logging in...');
              setStatusKind('success');
            } else {
              setProgress(1);
              setStatus('Blink once to log in...');
              setStatusKind('active');
            }
          } else {
            // Trigger as soon as eyes reopen (or 250ms after dip) and compute descriptor ONCE
            const elapsed = Date.now() - sawEyesClosedAtRef.current;
            if (avgEAR > blinkThreshold || elapsed > 250) {
              livenessDoneRef.current = true;
              setProgress(2);
              setStatus('Matching your face...');
              setStatusKind('success');

              const fullDet = await faceapi
                .detectSingleFace(video, DETECTOR_OPTIONS)
                .withFaceLandmarks(true)
                .withFaceDescriptor();

              if (!isMountedRef.current) return;

              if (fullDet && onMatchDescriptorRef.current) {
                onMatchDescriptorRef.current(Array.from(fullDet.descriptor));
              } else {
                // Rare case: face moved out on exact match frame — reset smoothly
                livenessDoneRef.current = false;
                sawEyesClosedAtRef.current = 0;
                setProgress(1);
                setStatus('Hold still and blink once...');
                setStatusKind('active');
              }
            }
          }
        }
      } catch (err) {
        console.warn('[FACE] Frame processing error:', err);
        frameErrorCountRef.current += 1;
        if (frameErrorCountRef.current >= 3 && isMountedRef.current) {
          setError(`Face detection error: ${err?.message || String(err)}`);
          setStatusKind('error');
        }
      } finally {
        busyRef.current = false;
      }
    }, intervalMs);

    return () => {
      if (scanTimerRef.current) {
        clearInterval(scanTimerRef.current);
        scanTimerRef.current = null;
      }
    };
  }, [modelsReady, cameraReady, mode, resetKey]);

  const handleCameraChange = (e) => {
    const id = e.target.value;
    setSelectedDeviceId(id);
    startCamera(id);
  };

  return (
    <div className="face-scanner">
      <div className="face-scanner-header">
        <h3>
          {mode === 'enroll'
            ? `Enroll Face Scan${targetLabel ? ` — ${targetLabel}` : ''}`
            : 'Face Recognition Login'}
        </h3>
        {cameras.length > 1 && (
          <select
            className="face-camera-select"
            value={selectedDeviceId}
            onChange={handleCameraChange}
            title="Select Camera"
          >
            {cameras.map((cam, idx) => (
              <option key={cam.deviceId || idx} value={cam.deviceId}>
                {cam.label || `Camera ${idx + 1}`}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className={`face-video-frame ${statusKind}`}>
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="face-video"
        />
        <div className="face-guide-overlay">
          <div className={`face-guide-oval ${statusKind}`} />
        </div>
        {!cameraReady && !error && (
          <div className="face-loading-overlay">
            <div className="face-spinner" />
            <span>{status}</span>
          </div>
        )}
      </div>

      {mode === 'enroll' && (
        <div className="face-progress-dots">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className={`face-dot ${progress > i ? 'done' : progress === i ? 'current' : ''}`}
            />
          ))}
        </div>
      )}

      {mode === 'login' && (
        <div className="face-liveness-steps">
          <span className={`liveness-pill ${progress >= 1 ? 'done' : 'active'}`}>1. Face</span>
          <span className={`liveness-pill ${progress >= 2 ? 'done' : progress === 1 ? 'active' : ''}`}>2. Blink</span>
          <span className={`liveness-pill ${statusKind === 'success' && progress >= 2 ? 'done' : ''}`}>3. Login</span>
        </div>
      )}

      {(error || externalError) ? (
        <div className="face-status error">{error || externalError}</div>
      ) : (
        <div className={`face-status ${statusKind}`}>{status}</div>
      )}

      <div className="face-scanner-actions">
        {error && (
          <button
            type="button"
            className="face-btn face-btn-retry"
            onClick={() => startCamera(selectedDeviceId)}
          >
            Retry Camera
          </button>
        )}
        <button type="button" className="face-btn face-btn-cancel" onClick={onCancel}>
          {mode === 'login' ? cancelLabel : 'Cancel'}
        </button>
      </div>
    </div>
  );
}

export default FaceScanner;
