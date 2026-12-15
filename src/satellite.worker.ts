// Computes the satellite ground's pixels off the main thread.
import { groundPixels } from './satelliteGround';

self.onmessage = (e: MessageEvent<number>) => {
  const px = groundPixels(e.data);
  (self as unknown as Worker).postMessage(px, [px.data.buffer]);
};
