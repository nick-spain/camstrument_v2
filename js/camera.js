// Webcam access through getUserMedia.

let stream = null;

export function cameraSupported() {
  return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
}

export async function openCamera(video, deviceId) {
  stopCamera(video);
  const video_ = {
    width: { ideal: 640 },
    height: { ideal: 480 },
    frameRate: { ideal: 30 },
  };
  if (deviceId) video_.deviceId = { exact: deviceId };
  else video_.facingMode = 'user';
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: video_, audio: false });
  } catch (e) {
    // A saved camera may have been unplugged: retry with any camera.
    if (deviceId && (e.name === 'OverconstrainedError' || e.name === 'NotFoundError')) {
      return openCamera(video, '');
    }
    throw e;
  }
  video.srcObject = stream;
  await video.play();
}

export function stopCamera(video) {
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = null;
  if (video) video.srcObject = null;
}

export async function listCameras() {
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices
    .filter((d) => d.kind === 'videoinput')
    .map((d, i) => ({ value: d.deviceId, label: d.label || `Camera ${i + 1}` }));
}

/** A friendly message for getUserMedia errors. */
export function cameraErrorMessage(e) {
  switch (e && e.name) {
    case 'NotAllowedError':
      return 'Camera permission was blocked. Allow it in the address bar, or try the demo instead.';
    case 'NotFoundError':
      return 'No camera was found. Plug one in, or try the demo instead.';
    case 'NotReadableError':
      return 'The camera is busy in another app. Close that app, or try the demo instead.';
    default:
      return `Couldn't start the camera (${(e && e.message) || e}).`;
  }
}
