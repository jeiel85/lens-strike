// 후면 카메라 영상을 video 요소에 연결한다. 영상은 이 기기 안에서만 쓰고 저장·전송하지 않는다.

export class CameraError extends Error {
  constructor(
    message: string,
    readonly reason: 'insecure' | 'unsupported' | 'denied' | 'notfound' | 'busy' | 'timeout' | 'unknown',
  ) {
    super(message);
  }
}

/** 권한을 허용한 뒤 영상이 나오기까지 기다리는 최대 시간. 느린 기기(에뮬레이터 약 10초)보다 넉넉하게 둔다. */
export const CAMERA_START_TIMEOUT_MS = 20000;

export async function startCamera(video: HTMLVideoElement, timeoutMs = CAMERA_START_TIMEOUT_MS): Promise<MediaStream> {
  if (!window.isSecureContext) {
    throw new CameraError('카메라는 HTTPS 주소에서만 쓸 수 있습니다.', 'insecure');
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new CameraError('이 브라우저는 카메라를 지원하지 않습니다. Chrome 또는 Safari로 열어 주세요.', 'unsupported');
  }
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
    });
  } catch (err) {
    const name = err instanceof DOMException ? err.name : '';
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      throw new CameraError('카메라 권한이 거부되었습니다. 브라우저 주소창의 권한 설정에서 카메라를 허용해 주세요.', 'denied');
    }
    if (name === 'NotFoundError' || name === 'OverconstrainedError') {
      throw new CameraError('사용할 수 있는 카메라를 찾지 못했습니다.', 'notfound');
    }
    if (name === 'NotReadableError' || name === 'AbortError') {
      throw new CameraError('다른 앱이 카메라를 쓰고 있습니다. 카메라를 쓰는 앱을 닫고 다시 시도해 주세요.', 'busy');
    }
    throw new CameraError(`카메라를 켜지 못했습니다: ${err instanceof Error ? err.message : String(err)}`, 'unknown');
  }
  video.srcObject = stream;
  video.muted = true;
  video.playsInline = true;
  try {
    await withTimeout(waitForFrames(video), timeoutMs);
  } catch (err) {
    // 영상이 끝내 나오지 않으면 카메라를 켜 둔 채 두지 않는다
    stream.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
    if (err instanceof CameraError) throw err;
    throw new CameraError(`카메라 영상을 재생하지 못했습니다: ${err instanceof Error ? err.message : String(err)}`, 'unknown');
  }
  return stream;
}

/** 재생을 시작하고 영상 크기(첫 프레임 정보)를 알 때까지 기다린다 */
async function waitForFrames(video: HTMLVideoElement): Promise<void> {
  const sized = new Promise<void>((resolve) => {
    const check = () => {
      if (video.videoWidth === 0) return;
      video.removeEventListener('loadedmetadata', check);
      video.removeEventListener('resize', check);
      resolve();
    };
    video.addEventListener('loadedmetadata', check);
    video.addEventListener('resize', check);
    check();
  });
  await video.play();
  await sized;
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () =>
        reject(
          new CameraError('카메라 영상이 나오지 않습니다. 다른 앱이 카메라를 쓰고 있지 않은지 확인하고 다시 시도해 주세요.', 'timeout'),
        ),
      ms,
    );
    work.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export function stopCamera(video: HTMLVideoElement): void {
  const stream = video.srcObject as MediaStream | null;
  stream?.getTracks().forEach((t) => t.stop());
  video.srcObject = null;
}

/**
 * 화면이 꺼졌다 켜지거나 다른 앱에 다녀왔을 때 영상을 되살린다.
 * 영상 트랙이 살아 있으면 멈춘 재생만 다시 걸고, 시스템이 카메라를 회수해 트랙이 끝났으면 카메라를 다시 켠다.
 */
export async function resumeCamera(video: HTMLVideoElement): Promise<void> {
  const stream = video.srcObject as MediaStream | null;
  const live = stream?.getVideoTracks().some((t) => t.readyState === 'live') ?? false;
  if (live) {
    if (video.paused) await video.play();
    return;
  }
  stopCamera(video);
  await startCamera(video);
}
