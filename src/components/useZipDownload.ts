import { useState } from 'react'
import { masteredName } from '../audio/master'
import { useBatch } from '../batch/useBatch'
import { buildZip } from '../batch/zip'
import { downloadBlob } from '../download'
import { errorCode } from '../errors'
import type { Upload } from '../store/useDrive'
import { usePromo } from '../store/usePromo'
import { useStudio } from '../store/useStudio'

/** Every finished song of the list in one ZIP. */
export async function zipResults(): Promise<Upload> {
  const entries = useBatch.getState().items.flatMap(({ file, result }) =>
    result ? [{ name: masteredName(file.name, result.format), blob: result.blob }] : [])
  return { name: 'Suno_Mastered.zip', blob: await buildZip(entries) }
}

export function useZipDownload() {
  const [zipping, setZipping] = useState(false)
  const downloadAll = async () => {
    setZipping(true)
    useStudio.setState({ error: null })
    try {
      const { name, blob } = await zipResults()
      downloadBlob(blob, name)
      usePromo.getState().exported()
    } catch (cause) {
      useStudio.setState({ error: errorCode(cause, 'zipFailed') })
    }
    setZipping(false)
  }
  return { zipping, downloadAll }
}
