import { masterFile } from '../audio/master'
import { createBatchStore } from './batchStore'

/** Song length from the media element, which reads only the file header. */
function probeDuration(file: File): Promise<number | null> {
  const url = URL.createObjectURL(file)
  const audio = new Audio()
  audio.preload = 'metadata'
  return new Promise<number | null>((resolve) => {
    audio.onloadedmetadata = () => resolve(Number.isFinite(audio.duration) ? audio.duration : null)
    audio.onerror = () => resolve(null)
    setTimeout(() => resolve(null), 5000)
    audio.src = url
  }).finally(() => {
    audio.removeAttribute('src')
    URL.revokeObjectURL(url)
  })
}

export const useBatch = createBatchStore(masterFile, probeDuration)
