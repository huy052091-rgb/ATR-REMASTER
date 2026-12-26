import { useState } from 'react'
import { masteredName } from '../audio/master'
import { useBatch } from '../batch/useBatch'
import { buildZip } from '../batch/zip'
import { downloadBlob } from '../download'
import { userMessage } from '../errors'
import { useStudio } from '../store/useStudio'

export function useZipDownload() {
  const [zipping, setZipping] = useState(false)
  const downloadAll = async () => {
    setZipping(true)
    useStudio.setState({ error: null })
    try {
      const entries = useBatch.getState().items.flatMap(({ file, result }) =>
        result ? [{ name: masteredName(file.name, result.format), blob: result.blob }] : [])
      downloadBlob(await buildZip(entries), 'Suno_Mastered.zip')
    } catch (cause) {
      useStudio.setState({ error: userMessage(cause, 'Không tạo được file ZIP. Hãy tải lẻ từng bài.') })
    }
    setZipping(false)
  }
  return { zipping, downloadAll }
}
