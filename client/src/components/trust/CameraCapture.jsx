import { useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { msg } from '@/i18n';

/**
 * Takes a live photo with the device camera (front camera on phones, webcam on computers).
 * Falls back to the phone's camera app through a file input when the browser has no camera access.
 */
export function CameraCapture({ onCapture, onCancel }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    if (!navigator.mediaDevices?.getUserMedia) {
      setError(msg('This browser cannot open the camera. Use "Take or choose photo" instead.'));
      return undefined;
    }
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 } }, audio: false })
      .then((stream) => {
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) videoRef.current.srcObject = stream;
      })
      .catch(() =>
        setError(
          msg('Camera access was blocked. Allow the camera, or use "Take or choose photo".'),
        ),
      );
    return () => {
      active = false;
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const take = () => {
    const video = videoRef.current;
    if (!video?.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0);
    canvas.toBlob(
      (blob) => blob && onCapture(new File([blob], 'selfie.jpg', { type: 'image/jpeg' })),
      'image/jpeg',
      0.9,
    );
  };

  return (
    <div className="grid gap-3">
      {error ? (
        <Alert variant="warning">{error}</Alert>
      ) : (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          onLoadedData={() => setReady(true)}
          className="aspect-[4/3] w-full -scale-x-100 rounded-xl bg-black object-cover"
          aria-label={msg('Camera preview')}
        />
      )}
      <div className="flex flex-wrap gap-2">
        {!error && (
          <Button type="button" onClick={take} disabled={!ready}>
            <Camera aria-hidden /> {msg('Take selfie')}
          </Button>
        )}
        <Button type="button" variant="outline" onClick={onCancel}>
          <RefreshCw aria-hidden /> {msg('Cancel')}
        </Button>
      </div>
    </div>
  );
}
