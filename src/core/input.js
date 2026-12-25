// Unified input: keyboard, touch swipe gestures and on-screen touch buttons.

const KEY_ACTIONS = {
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ArrowUp: 'jump',
  KeyW: 'jump',
  Space: 'jump',
  ArrowDown: 'slide',
  KeyS: 'slide',
};

export class Input {
  /**
   * @param {{canvas: HTMLCanvasElement, touchRoot: HTMLElement, handler: (action:string, data?:any)=>void}} opts
   */
  constructor({ canvas, touchRoot, handler }) {
    this.canvas = canvas;
    this.touchRoot = touchRoot;
    this.handler = handler;
    /** When true (gameplay), movement keys + swipes are captured. */
    this.capture = false;
    this.swipe = { id: null, x: 0, y: 0, t: 0, fired: false };
    this._btnPointers = new Map();

    this._onKeyDown = this._onKeyDown.bind(this);
    this._onPointerDown = this._onPointerDown.bind(this);
    this._onPointerMove = this._onPointerMove.bind(this);
    this._onPointerUp = this._onPointerUp.bind(this);
    this._onBtnDown = this._onBtnDown.bind(this);
    this._onBtnUp = this._onBtnUp.bind(this);

    this._bind();
  }

  _fire(action, data) {
    try {
      this.handler(action, data);
    } catch (err) {
      console.error('Input handler error', err);
    }
  }

  setCapture(on) {
    this.capture = !!on;
    if (!on) {
      this.swipe.id = null;
      this._clearButtons();
    }
  }

  _clearButtons() {
    if (!this.touchRoot) return;
    this.touchRoot.querySelectorAll('.tc-btn.is-down').forEach((b) => b.classList.remove('is-down'));
    this._btnPointers.clear();
  }

  _bind() {
    window.addEventListener('keydown', this._onKeyDown);

    window.addEventListener('pointerdown', this._onPointerDown, { passive: true });
    window.addEventListener('pointermove', this._onPointerMove, { passive: true });
    window.addEventListener('pointerup', this._onPointerUp, { passive: true });
    window.addEventListener('pointercancel', this._onPointerUp, { passive: true });

    // block pinch-zoom / double-tap zoom / context menus on the play surface
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('gesturechange', (e) => e.preventDefault());
    window.addEventListener(
      'touchmove',
      (e) => {
        if (e.touches && e.touches.length > 1) e.preventDefault();
      },
      { passive: false }
    );
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.canvas.addEventListener('dblclick', (e) => e.preventDefault());

    if (this.touchRoot) {
      const btns = this.touchRoot.querySelectorAll('[data-action]');
      btns.forEach((btn) => {
        btn.addEventListener('pointerdown', this._onBtnDown);
        btn.addEventListener('pointerup', this._onBtnUp);
        btn.addEventListener('pointercancel', this._onBtnUp);
        btn.addEventListener('lostpointercapture', this._onBtnUp);
        btn.addEventListener('contextmenu', (e) => e.preventDefault());
      });
    }
  }

  // ------------------------------------------------------------------ keys
  _onKeyDown(e) {
    const t = e.target;
    const tag = t && t.tagName ? t.tagName : '';
    const isField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

    // global shortcuts that work even in modals
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (e.repeat) return;
      this._fire(e.code === 'Escape' ? 'escape' : 'pauseKey');
      if (this.capture) e.preventDefault();
      return;
    }
    if (e.code === 'KeyM' && !e.repeat) {
      this._fire('mute');
      return;
    }

    if (!this.capture) {
      if (e.code === 'Enter' && !e.repeat && !isField) {
        const active = document.activeElement;
        if (active && active.tagName === 'BUTTON') return; // native click handles it
        this._fire('confirm');
      }
      return;
    }

    if (isField) return;
    const action = KEY_ACTIONS[e.code];
    if (!action) return;
    e.preventDefault();
    if (e.repeat) return;
    this._fire(action, { source: 'key', code: e.code });
  }

  // ---------------------------------------------------------------- swipe
  _onPointerDown(e) {
    if (!this.capture) return;
    if (e.pointerType === 'mouse') return;
    const t = e.target;
    if (t && t.closest && t.closest('button, input, a, .modal-layer, .touch-controls')) return;
    if (this.swipe.id !== null) return;
    this.swipe.id = e.pointerId;
    this.swipe.x = e.clientX;
    this.swipe.y = e.clientY;
    this.swipe.t = performance.now();
    this.swipe.fired = false;
  }

  _onPointerMove(e) {
    const s = this.swipe;
    if (s.id !== e.pointerId || s.fired || !this.capture) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    const adx = Math.abs(dx);
    const ady = Math.abs(dy);
    const th = Math.max(20, Math.min(window.innerWidth, window.innerHeight) * 0.042);
    if (adx < th && ady < th) return;
    s.fired = true;
    if (adx > ady) {
      this._fire(dx > 0 ? 'right' : 'left', { source: 'swipe' });
    } else {
      this._fire(dy < 0 ? 'jump' : 'slide', { source: 'swipe' });
    }
  }

  _onPointerUp(e) {
    if (this.swipe.id === e.pointerId) {
      this.swipe.id = null;
    }
  }

  // ---------------------------------------------------------- touch buttons
  _onBtnDown(e) {
    const btn = e.currentTarget;
    const action = btn.dataset.action;
    if (!action) return;
    e.preventDefault();
    e.stopPropagation();
    btn.classList.add('is-down');
    try {
      btn.setPointerCapture(e.pointerId);
    } catch {
      /* not fatal */
    }
    this._btnPointers.set(e.pointerId, btn);
    if (navigator.vibrate && action) {
      try {
        navigator.vibrate(8);
      } catch {
        /* ignore */
      }
    }
    this._fire(action, { source: 'touch' });
  }

  _onBtnUp(e) {
    const btn = this._btnPointers.get(e.pointerId) || e.currentTarget;
    this._btnPointers.delete(e.pointerId);
    if (btn) btn.classList.remove('is-down');
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('pointercancel', this._onPointerUp);
  }
}
