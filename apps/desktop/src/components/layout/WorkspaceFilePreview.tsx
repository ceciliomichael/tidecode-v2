import { useEffect, useState } from 'react'
import { Markdown } from '../ui/components/markdown/Markdown'
import styles from './WorkspaceFilePreview.module.css'

interface ImageSource {
  data: ArrayBuffer | string
  mime: string
}

function PreviewImage({ data, mime, name }: ImageSource & { name: string }) {
  const [loaded, setLoaded] = useState<(ImageSource & { url: string })>()
  const [failed, setFailed] = useState<string>()
  useEffect(() => {
    const url = URL.createObjectURL(new Blob([data], { type: mime }))
    setLoaded({ data, mime, url })
    return () => URL.revokeObjectURL(url)
  }, [data, mime])

  const url = loaded?.data === data && loaded.mime === mime ? loaded.url : undefined
  return <section className={styles.image} aria-label="Image preview" tabIndex={0}>
    {!url ? <p role="status">Loading preview…</p> : failed === url ? <p role="alert">This image could not be displayed.</p>
      : <img src={url} alt={name} draggable={false} onError={() => setFailed(url)} />}
  </section>
}

type Props = { kind: 'markdown'; text: string } | ({ kind: 'image'; name: string } & ImageSource)

export function WorkspaceFilePreview(props: Props) {
  if (props.kind === 'image') return <PreviewImage data={props.data} mime={props.mime} name={props.name} />
  return <section className={styles.markdown} aria-label="Markdown preview" tabIndex={0}>
    <Markdown content={props.text} extensions={{ directives: false, diagrams: false }}
      taskListMode="readonly"
      components={{
        a: ({ children }) => <span>{children}</span>,
        img: ({ alt }) => <span>{alt ?? 'Image'} (not loaded)</span>,
      }}
    />
  </section>
}
