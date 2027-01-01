import * as T from 'three'

// An eye that looks straight ahead, with the horizon wherever the picture wants it. Upright things stay upright.
export class Eye {
  readonly camera = new T.PerspectiveCamera(40, 1, .1, 1400)
  w = 1
  h = 1
  focal = 1
  horizon = 0
  aim(w: number, h: number, focal: number, horizon: number) {
    Object.assign(this, { w, h, focal, horizon })
    this.camera.aspect = w / h
    this.camera.fov = 2 * Math.atan(h / 2 / focal) * 180 / Math.PI
    this.camera.updateProjectionMatrix()
    this.camera.projectionMatrix.elements[9] = 2 * horizon / h - 1
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert()
  }
  // The place in the world that is seen at this pixel, this far away.
  spot(x: number, y: number, far: number, out = new T.Vector3()) { return out.set((x - this.w / 2) / this.focal * far, (this.horizon - y) / this.focal * far, -far) }
}
