import { encodeMp3 } from './mp3Encode'

const scope = self as unknown as { onmessage: unknown; postMessage(message: unknown): void }

scope.onmessage = ({ data }: MessageEvent<{ left: Float32Array; right: Float32Array; sampleRate: number }>) => {
  scope.postMessage(new Blob(encodeMp3(data.left, data.right, data.sampleRate), { type: 'audio/mpeg' }))
}
