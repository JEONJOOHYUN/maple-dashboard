import type { VectorLike } from './types/VectorLike';
import { rad } from './utils/utils';

const lifetime = 3000;

export class Particle {
  private _elapsed: number = 0;
  position: VectorLike = { x: 0, y: 0 };
  force: VectorLike = { x: 0, y: 0 };
  color: string = '';
  isDestroy: boolean = false;

  constructor(x: number, y: number) {
    this.position.x = x;
    this.position.y = y;

    const force = Math.random() * 250;
    const ang = rad(90 * Math.random() - 180);
    const fx = Math.cos(ang) * force;
    const fy = Math.sin(ang) * force;
    this.color = `hsl(${Math.random() * 360} 50% 50%)`;
    this.force = { x: fx, y: fy };
  }

  update(deltaTime: number) {
    this._elapsed += deltaTime;
    // In place, the same arithmetic as Vector.add(position, Vector.mul(force, deltaTime / 100)) without two new
    // objects per particle per physics step (200 particles a burst).
    const k = deltaTime / 100;
    this.position.x = this.position.x + this.force.x * k;
    this.position.y = this.position.y + this.force.y * k;
    this.force.y += (10 * deltaTime) / 100;
    if (this._elapsed > lifetime) {
      this.isDestroy = true;
    }
  }

  /** Sets the alpha and fill and draws; ParticleManager.render saves and restores the context around all of them. */
  render(ctx: CanvasRenderingContext2D) {
    ctx.globalAlpha = 1 - (this._elapsed / lifetime) ** 2;
    ctx.fillStyle = this.color;
    ctx.fillRect(this.position.x, this.position.y, 20, 20);
  }
}
