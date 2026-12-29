const part = 8 * 1024 * 1024
export async function getMedia(bucket, id, size, offset, length) {
  if (size <= 48 * 1024 * 1024) return bucket.get(id, { range: { offset, length } })
  return {
    body: new ReadableStream({
      async pull(controller) {
        const start = offset % part,
          n = Math.min(length, part - start)
        const o = await bucket.get(id + '-' + Math.floor(offset / part), {
          range: { offset: start, length: n },
        })
        if (!o) throw Error('Missing part')
        controller.enqueue(new Uint8Array(await new Response(o.body).arrayBuffer()))
        length -= n
        offset += n
        if (!length) controller.close()
      },
    }),
  }
}
export { part }
