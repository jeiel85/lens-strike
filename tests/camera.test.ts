import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CameraError, startCamera } from '../src/vision/camera';

/** 브라우저 없이 video 요소와 카메라 스트림 흉내 */
function fakeVideo(play: () => Promise<void>) {
  const listeners = new Map<string, Set<() => void>>();
  return {
    srcObject: null as unknown,
    muted: false,
    playsInline: false,
    videoWidth: 0,
    play,
    addEventListener(type: string, fn: () => void) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    },
    removeEventListener(type: string, fn: () => void) {
      listeners.get(type)?.delete(fn);
    },
    emit(type: string) {
      for (const fn of [...(listeners.get(type) ?? [])]) fn();
    },
  };
}

function fakeStream() {
  const track = { stop: vi.fn() };
  return { track, stream: { getTracks: () => [track] } };
}

describe('startCamera', () => {
  let stream: ReturnType<typeof fakeStream>;

  beforeEach(() => {
    vi.useFakeTimers();
    stream = fakeStream();
    vi.stubGlobal('window', { isSecureContext: true });
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: vi.fn(async () => stream.stream) } });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('영상 크기를 알게 되면 끝난다', async () => {
    const video = fakeVideo(async () => {});
    const started = startCamera(video as unknown as HTMLVideoElement, 1000);
    await vi.advanceTimersByTimeAsync(10);
    video.videoWidth = 1280;
    video.emit('loadedmetadata');
    await expect(started).resolves.toBe(stream.stream);
    expect(stream.track.stop).not.toHaveBeenCalled();
  });

  it('영상이 끝내 나오지 않으면 시간 제한 오류를 내고 카메라를 끈다', async () => {
    const video = fakeVideo(() => new Promise<void>(() => {})); // play()가 끝나지 않는 기기
    const started = startCamera(video as unknown as HTMLVideoElement, 1000);
    const check = expect(started).rejects.toMatchObject({ reason: 'timeout' });
    await vi.advanceTimersByTimeAsync(1000);
    await check;
    expect(stream.track.stop).toHaveBeenCalled();
    expect(video.srcObject).toBeNull();
  });

  it('재생이 거부되면 카메라를 끄고 CameraError로 알린다', async () => {
    const video = fakeVideo(async () => {
      throw new Error('play blocked');
    });
    const err = await startCamera(video as unknown as HTMLVideoElement, 1000).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CameraError);
    expect(stream.track.stop).toHaveBeenCalled();
  });
});

describe('resumeCamera', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('트랙이 살아 있으면 멈춘 재생만 다시 건다', async () => {
    const { resumeCamera } = await import('../src/vision/camera');
    const getUserMedia = vi.fn();
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
    const play = vi.fn(async () => {});
    const video = { srcObject: { getVideoTracks: () => [{ readyState: 'live' }] }, paused: true, play };
    await resumeCamera(video as unknown as HTMLVideoElement);
    expect(play).toHaveBeenCalledOnce();
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it('트랙이 끝났으면 카메라를 다시 켠다', async () => {
    const { resumeCamera } = await import('../src/vision/camera');
    const fresh = fakeStream();
    const getUserMedia = vi.fn(async () => fresh.stream);
    vi.stubGlobal('window', { isSecureContext: true });
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
    const oldTrack = { readyState: 'ended', stop: vi.fn() };
    const video = fakeVideo(async () => {});
    video.srcObject = { getVideoTracks: () => [oldTrack], getTracks: () => [oldTrack] };
    video.videoWidth = 1280;
    await resumeCamera(video as unknown as HTMLVideoElement);
    expect(oldTrack.stop).toHaveBeenCalled();
    expect(getUserMedia).toHaveBeenCalledOnce();
    expect(video.srcObject).toBe(fresh.stream);
  });
});
