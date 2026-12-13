import { writeFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

// Bake each of the game's own ships for browsers which block WebGL contexts.
const server = await createServer({ server: { host: '127.0.0.1', port: 0 } })
await server.listen()
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
  await page.goto(server.resolvedUrls.local[0])
  const atlases = await page.evaluate(async () => {
    const { World } = await import('/src/scene/world.ts')
    const { ships } = await import('/src/scene/craft.ts')
    return ships.map((_, i) => {
      const atlas = document.createElement('canvas')
      atlas.width = 1600
      atlas.height = 1300
      const paint = atlas.getContext('2d')
      const view = new World(document.createElement('canvas'))
      view.motion = false
      view.changeShip(i)
      view.menu(0)
      paint.drawImage(view.renderer.domElement, 0, 0)
      const camera = view.lobby
      camera.position.set(0, 7.1, 13)
      camera.lookAt(0, 0, 0)
      Object.assign(camera, { left: -5.4, right: 5.4, top: 4.68, bottom: -6.12 })
      camera.updateProjectionMatrix()
      view.renderer.setSize(400, 400)
      view.ship.group.rotation.set(0, 0, 0)
      view.ship.update(0, true, 0)
      view.renderer.render(view.scene, camera)
      paint.drawImage(view.renderer.domElement, 0, 900)
      view.dispose()
      return atlas.toDataURL('image/webp', .95).split(',')[1]
    })
  })
  await Promise.all(atlases.map((data, i) => writeFile(
    new URL(`../client/public/ship-${i}.webp`, import.meta.url), Buffer.from(data, 'base64'),
  )))
} finally {
  await browser.close()
  await server.close()
}
