import { db, newId } from '../db'

const MAX_SIDE = 1600
const MAX_CHARS = 400_000 // about 300 KB once written as text
const THUMB = 168

function draw(image: ImageBitmap, width: number, height: number, scale: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const c = canvas.getContext('2d')!
  c.fillStyle = '#fff' // JPEG has no transparency
  c.fillRect(0, 0, width, height)
  const [w, h] = [image.width * scale, image.height * scale]
  c.drawImage(image, (width - w) / 2, (height - h) / 2, w, h)
  return canvas
}

/** Redrawing the photo also drops hidden details such as where it was taken. */
function shrink(image: ImageBitmap): string {
  let scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height))
  for (;;) {
    const canvas = draw(image, Math.max(1, Math.round(image.width * scale)), Math.max(1, Math.round(image.height * scale)), scale)
    for (const quality of [0.82, 0.7, 0.58]) {
      const data = canvas.toDataURL('image/jpeg', quality)
      if (data.length <= MAX_CHARS) return data
    }
    scale *= 0.75
  }
}

/** Saves a small copy of a picture on this device and returns its id. */
export async function addPhoto(file: Blob): Promise<string> {
  const image = await createImageBitmap(file)
  try {
    const id = newId()
    const data = shrink(image)
    const thumb = draw(image, THUMB, THUMB, THUMB / Math.min(image.width, image.height)).toDataURL('image/jpeg', 0.7)
    await db.transaction('rw', db.photos, db.thumbs, async () => {
      await db.photos.add({ id, data })
      await db.thumbs.add({ id, data: thumb })
    })
    return id
  } finally {
    image.close()
  }
}
