import Box2DFactory from 'box2d-wasm';
import type { StageDef } from './stage';
import type { IPhysics } from './IPhysics';
import type { MapEntity, MapEntityState } from './types/MapEntity.type';

// maple-dashboard: every `new b2*` mallocs on the wasm heap and is kept in the class's JS wrapper cache until
// Box2D.destroy(). The original never destroyed its temporaries, and impact() made one b2Vec2 per marble on the board
// at every impact: with 550 marbles a one-minute race left about 56 MB on the wasm heap (which never shrinks) and
// 3.6 million cached wrappers (~430 MB of JS heap) behind it (measured in Node, 2026-12-05). Temporaries are now
// destroyed once Box2D has copied them, and the per-impact / per-shake vector is one scratch b2Vec2.
export class Box2dPhysics implements IPhysics {
  private Box2D!: typeof Box2D & EmscriptenModule;
  private gravity!: Box2D.b2Vec2;
  private world!: Box2D.b2World;
  /** Reused for impulses: Box2D reads it by value, so nothing keeps a reference to it between calls. */
  private scratch!: Box2D.b2Vec2;

  private marbleMap: { [id: number]: Box2D.b2Body } = {};
  // The entity's state object is handed to the renderer as is (getEntities), its angle refreshed each frame.
  private entities: ({ body: Box2D.b2Body } & MapEntityState)[] = [];

  private deleteCandidates: Box2D.b2Body[] = [];

  async init(): Promise<void> {
    this.Box2D = await Box2DFactory();
    this.gravity = new this.Box2D.b2Vec2(0, 10);
    this.world = new this.Box2D.b2World(this.gravity);
    this.scratch = new this.Box2D.b2Vec2(0, 0);
    console.log('box2d ready');
  }

  clear(): void {
    this.clearEntities();
  }

  clearMarbles(): void {
    Object.values(this.marbleMap).forEach((body) => {
      this.world.DestroyBody(body);
    });
    this.marbleMap = {};
  }

  createStage(stage: StageDef): void {
    this.createEntities(stage.entities);
  }

  createEntities(entities?: MapEntity[]) {
    if (!entities) return;

    const bodyTypes = {
      static: this.Box2D.b2_staticBody,
      kinematic: this.Box2D.b2_kinematicBody,
    } as const;

    // CreateBody copies the body def, CreateFixture clones the shape and SetTwoSided / SetTransform copy the vectors,
    // so every temporary is freed right after use (the stage is built again at every setMembers).
    const { destroy } = this.Box2D;
    entities.forEach((entity) => {
      const bodyDef = new this.Box2D.b2BodyDef();
      bodyDef.set_type(bodyTypes[entity.type]);
      const body = this.world.CreateBody(bodyDef);
      destroy(bodyDef);

      const fixtureDef = new this.Box2D.b2FixtureDef();
      fixtureDef.set_density(entity.props.density);
      fixtureDef.set_restitution(entity.props.restitution);

      switch (entity.shape.type) {
        case 'box': {
          const shape = new this.Box2D.b2PolygonShape();
          shape.SetAsBox(entity.shape.width, entity.shape.height, 0, entity.shape.rotation);
          fixtureDef.set_shape(shape);
          body.CreateFixture(fixtureDef);
          destroy(shape);
          break;
        }
        case 'polyline': {
          // (The original also made one unused b2EdgeShape here.)
          const v1 = new this.Box2D.b2Vec2(0, 0);
          const v2 = new this.Box2D.b2Vec2(0, 0);
          const edge = new this.Box2D.b2EdgeShape();
          for (let i = 0; i < entity.shape.points.length - 1; i++) {
            const p1 = entity.shape.points[i];
            const p2 = entity.shape.points[i + 1];
            v1.Set(p1[0], p1[1]);
            v2.Set(p2[0], p2[1]);
            edge.SetTwoSided(v1, v2);
            body.CreateFixture(edge, 1);
          }
          destroy(edge);
          destroy(v2);
          destroy(v1);
          break;
        }
        case 'circle': {
          const shape = new this.Box2D.b2CircleShape();
          shape.set_m_radius(entity.shape.radius);
          fixtureDef.set_shape(shape);
          body.CreateFixture(fixtureDef);
          destroy(shape);
          break;
        }
      }
      destroy(fixtureDef);

      body.SetAngularVelocity(entity.props.angularVelocity);
      const at = this.scratch;
      at.Set(entity.position.x, entity.position.y);
      body.SetTransform(at, 0);
      this.entities.push({
        body,
        x: entity.position.x,
        y: entity.position.y,
        angle: 0,
        shape: entity.shape,
        life: entity.props.life ?? -1,
      });
    });
  }

  clearEntities() {
    this.entities.forEach((entity) => {
      this.world.DestroyBody(entity.body);
    });
    this.entities = [];
  }

  createMarble(id: number, x: number, y: number): void {
    const { destroy } = this.Box2D;
    const circleShape = new this.Box2D.b2CircleShape();
    circleShape.set_m_radius(0.25);

    const bodyDef = new this.Box2D.b2BodyDef();
    bodyDef.set_type(this.Box2D.b2_dynamicBody);
    const at = this.scratch;
    at.Set(x, y);
    bodyDef.set_position(at);

    const body = this.world.CreateBody(bodyDef);
    body.CreateFixture(circleShape, 1 + Math.random());
    body.SetAwake(false);
    body.SetEnabled(false);
    this.marbleMap[id] = body;
    // Copied by CreateBody / cloned by CreateFixture: up to 550 of each at every setMembers otherwise.
    destroy(bodyDef);
    destroy(circleShape);
  }

  shakeMarble(id: number): void {
    const body = this.marbleMap[id];
    if (body) {
      const push = this.scratch;
      push.Set(Math.random() * 10 - 5, Math.random() * 10 - 5);
      body.ApplyLinearImpulseToCenter(push, true);
    }
  }

  removeMarble(id: number): void {
    const marble = this.marbleMap[id];
    if (marble) {
      this.world.DestroyBody(marble);
      delete this.marbleMap[id];
    }
  }

  getMarblePosition(id: number): { x: number; y: number; angle: number } {
    const marble = this.marbleMap[id];
    if (marble) {
      const pos = marble.GetPosition();
      return { x: pos.x, y: pos.y, angle: marble.GetAngle() };
    } else {
      return { x: 0, y: 0, angle: 0 };
    }
  }

  getMarbleXY(id: number): { x: number; y: number } {
    const marble = this.marbleMap[id];
    if (!marble) return { x: 0, y: 0 };
    const pos = marble.GetPosition();
    return { x: pos.x, y: pos.y };
  }

  /**
   * The map's entities with their current angle. Called every frame: the state objects are updated in place instead
   * of copied (the original spread a new object per entity per frame). Callers only read them during the frame.
   */
  getEntities(): MapEntityState[] {
    for (const entity of this.entities) entity.angle = entity.body.GetAngle();
    return this.entities;
  }

  impact(id: number): void {
    const src = this.marbleMap[id];
    if (!src) return;

    // Same order as Object.values (integer keys ascend), without copying the map at every impact.
    const distVector = this.scratch;
    for (const key in this.marbleMap) {
      const body = this.marbleMap[key];
      if (body === src) continue;

      const pos = body.GetPosition();
      distVector.Set(pos.x, pos.y);
      distVector.op_sub(src.GetPosition());
      const distSq = distVector.LengthSquared();

      if (distSq < 100) {
        distVector.Normalize();
        const power = 1 - distVector.Length() / 10;
        distVector.op_mul(power * power * 5);
        body.ApplyLinearImpulseToCenter(distVector, true);
      }
    }
  }

  start(): void {
    for (const key in this.marbleMap) {
      const marble = this.marbleMap[key];
      marble.SetAwake(true);
      marble.SetEnabled(true);
    }
  }

  // contact 목록에는 AABB만 겹친 contact도 섞여 있고, 새 contact가 맨 앞에 붙으므로 전체를 순회해야 한다.
  private isTouchingAny(body: Box2D.b2Body): boolean {
    const { getPointer } = this.Box2D;
    for (let edge = body.GetContactList(); getPointer(edge) !== 0; edge = edge.next) {
      if (edge.contact.IsTouching()) return true;
    }
    return false;
  }

  step(deltaSeconds: number): void {
    this.deleteCandidates.forEach((body) => {
      this.world.DestroyBody(body);
    });
    this.deleteCandidates = [];

    this.world.Step(deltaSeconds, 6, 2);

    for (let i = this.entities.length - 1; i >= 0; i--) {
      const entity = this.entities[i];
      if (entity.life > 0) {
        if (this.isTouchingAny(entity.body)) {
          this.deleteCandidates.push(entity.body);
          this.entities.splice(i, 1);
        }
      }
    }
  }
}
