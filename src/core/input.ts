import * as THREE from 'three';

export interface InputCallbacks {
  onToggleDebug?: () => void;
  onTogglePause?: () => void;
  onToggleMute?: () => void;
  onToggleMap?: () => void;
  onTitleConfirm?: () => void;
}

export interface InputSnapshot {
  moveX: number;
  moveZ: number;
  aimWorldX: number;
  aimWorldZ: number;
  aimScreenX: number;
  aimScreenY: number;
  attackJustPressed: boolean;
  attackHeld: boolean;
  guardJustPressed: boolean;
  guardHeld: boolean;
  dashJustPressed: boolean;
  skillQJustPressed: boolean;
  skillEJustPressed: boolean;
  swapJustPressed: boolean;
  interactJustPressed: boolean;
}

export class InputManager {
  private readonly heldKeys = new Set<string>();
  private readonly justPressedKeys = new Set<string>();
  private pointerClientX = 0;
  private pointerClientY = 0;
  private hasPointerMoved = false;
  private lmbDown = false;
  private lmbJustPressed = false;
  private rmbDown = false;
  private rmbJustPressed = false;

  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly hitPoint = new THREE.Vector3();

  private rect: DOMRect;
  private resizeObserver: ResizeObserver;
  private readonly element: HTMLElement;
  private readonly callbacks: InputCallbacks;

  private aimWorldX = 0;
  private aimWorldZ = 0;

  constructor(element: HTMLElement, callbacks: InputCallbacks = {}) {
    this.element = element;
    this.callbacks = callbacks;
    this.rect = element.getBoundingClientRect();
    this.pointerClientX = this.rect.left + this.rect.width * 0.5;
    this.pointerClientY = this.rect.top + this.rect.height * 0.38;

    this.resizeObserver = new ResizeObserver(() => {
      this.rect = this.element.getBoundingClientRect();
    });
    this.resizeObserver.observe(element);

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('pointermove', this.onPointerMove, { passive: true });
    window.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointerup', this.onPointerUp);
    this.element.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('blur', this.clearAllInputs);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  private readonly onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private readonly clearAllInputs = () => {
    this.heldKeys.clear();
    this.justPressedKeys.clear();
    this.lmbDown = false;
    this.lmbJustPressed = false;
    this.rmbDown = false;
    this.rmbJustPressed = false;
  };

  private readonly onVisibilityChange = () => {
    if (document.hidden) {
      this.clearAllInputs();
    }
  };

  private readonly onKeyDown = (e: KeyboardEvent) => {
    const code = e.code;

    if (code === 'F3') {
      e.preventDefault();
      if (!e.repeat) this.callbacks.onToggleDebug?.();
      return;
    }

    if (code === 'Escape' || code === 'KeyP') {
      if (!e.repeat) this.callbacks.onTogglePause?.();
      return;
    }

    if (code === 'KeyM') {
      if (!e.repeat) this.callbacks.onToggleMap?.();
      return;
    }

    if (code === 'KeyN') {
      if (!e.repeat) this.callbacks.onToggleMute?.();
      return;
    }

    if (code === 'Enter' || code === 'Space') {
      if (document.body.dataset.state === 'title' && !e.repeat) {
        e.preventDefault();
        this.callbacks.onTitleConfirm?.();
        return;
      }
    }

    if (code === 'Tab' || code === 'Space') {
      if (document.body.dataset.state === 'playing') {
        e.preventDefault();
      }
    }

    if (!this.heldKeys.has(code)) {
      this.justPressedKeys.add(code);
    }
    this.heldKeys.add(code);
  };

  private readonly onKeyUp = (e: KeyboardEvent) => {
    this.heldKeys.delete(e.code);
  };

  private readonly onPointerMove = (e: PointerEvent) => {
    this.pointerClientX = e.clientX;
    this.pointerClientY = e.clientY;
    this.hasPointerMoved = true;
  };

  private readonly onPointerDown = (e: PointerEvent) => {
    // Ignore clicks on interactive HUD buttons/overlays
    const target = e.target as HTMLElement | null;
    if (target && target.closest('button, input, select, a, [data-hud-interactive="true"]')) {
      return;
    }

    this.pointerClientX = e.clientX;
    this.pointerClientY = e.clientY;
    this.hasPointerMoved = true;

    if (e.button === 0) {
      if (!this.lmbDown) this.lmbJustPressed = true;
      this.lmbDown = true;
    } else if (e.button === 2) {
      if (!this.rmbDown) this.rmbJustPressed = true;
      this.rmbDown = true;
    }
  };

  private readonly onPointerUp = (e: PointerEvent) => {
    if (e.button === 0) {
      this.lmbDown = false;
    } else if (e.button === 2) {
      this.rmbDown = false;
    }
  };

  public clearHeld(): void {
    this.clearAllInputs();
  }

  public sample(camera: THREE.Camera, playerX: number, playerZ: number): InputSnapshot {
    const left = this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft') ? 1 : 0;
    const right = this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight') ? 1 : 0;
    const up = this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp') ? 1 : 0;
    const down = this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown') ? 1 : 0;

    const moveX = right - left;
    const moveZ = down - up;

    if (this.hasPointerMoved && this.rect.width > 0 && this.rect.height > 0) {
      this.ndc.x = ((this.pointerClientX - this.rect.left) / this.rect.width) * 2 - 1;
      this.ndc.y = -(((this.pointerClientY - this.rect.top) / this.rect.height) * 2 - 1);
      this.raycaster.setFromCamera(this.ndc, camera);
      const hit = this.raycaster.ray.intersectPlane(this.groundPlane, this.hitPoint);
      if (hit) {
        this.aimWorldX = hit.x;
        this.aimWorldZ = hit.z;
      }
    } else {
      if (moveX !== 0 || moveZ !== 0) {
        this.aimWorldX = playerX + moveX * 4;
        this.aimWorldZ = playerZ + moveZ * 4;
      } else {
        this.aimWorldX = playerX;
        this.aimWorldZ = playerZ - 4;
      }
    }

    const snap: InputSnapshot = {
      moveX,
      moveZ,
      aimWorldX: this.aimWorldX,
      aimWorldZ: this.aimWorldZ,
      aimScreenX: this.pointerClientX - this.rect.left,
      aimScreenY: this.pointerClientY - this.rect.top,
      attackJustPressed: this.lmbJustPressed || this.justPressedKeys.has('KeyJ'),
      attackHeld: this.lmbDown || this.heldKeys.has('KeyJ'),
      guardJustPressed: this.rmbJustPressed || this.justPressedKeys.has('KeyK'),
      guardHeld: this.rmbDown || this.heldKeys.has('KeyK'),
      dashJustPressed: this.justPressedKeys.has('Space'),
      skillQJustPressed: this.justPressedKeys.has('KeyQ'),
      skillEJustPressed: this.justPressedKeys.has('KeyE'),
      swapJustPressed: this.justPressedKeys.has('Tab'),
      interactJustPressed: this.justPressedKeys.has('KeyR'),
    };

    this.lmbJustPressed = false;
    this.rmbJustPressed = false;
    this.justPressedKeys.clear();

    return snap;
  }

  public dispose(): void {
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.element.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('blur', this.clearAllInputs);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
  }
}
