export class InputHub {
  private held = new Set<string>();
  private justPressed = new Set<string>();
  private virtualHeld = new Set<string>();

  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onKeyUpBound: (e: KeyboardEvent) => void;
  private onBlurBound: () => void;
  private onVisBound: () => void;

  private keyListener?: (code: string) => void;

  constructor() {
    this.onKeyDownBound = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (!this.held.has(e.code)) {
        this.justPressed.add(e.code);
      }
      this.held.add(e.code);
      this.keyListener?.(e.code);
    };

    this.onKeyUpBound = (e: KeyboardEvent) => {
      this.held.delete(e.code);
    };

    this.onBlurBound = () => {
      this.clearAll();
    };

    this.onVisBound = () => {
      if (document.hidden) {
        this.clearAll();
      }
    };
  }

  public attach(onKeyDown?: (code: string) => void): void {
    this.keyListener = onKeyDown;
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('blur', this.onBlurBound);
    document.addEventListener('visibilitychange', this.onVisBound);
  }

  public detach(): void {
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('blur', this.onBlurBound);
    document.removeEventListener('visibilitychange', this.onVisBound);
    this.clearAll();
  }

  public clearAll(): void {
    this.held.clear();
    this.justPressed.clear();
    this.virtualHeld.clear();
  }

  public setVirtualKey(code: string, down: boolean): void {
    if (down) {
      if (!this.virtualHeld.has(code)) {
        this.justPressed.add(code);
        this.keyListener?.(code);
      }
      this.virtualHeld.add(code);
    } else {
      this.virtualHeld.delete(code);
    }
  }

  public isDown(code: string): boolean {
    return this.held.has(code) || this.virtualHeld.has(code);
  }

  public isHeld(code: string): boolean {
    return this.isDown(code);
  }

  public consumePress(code: string): boolean {
    if (this.justPressed.has(code)) {
      this.justPressed.delete(code);
      return true;
    }
    return false;
  }

  public endFrame(): void {
    this.justPressed.clear();
  }
}
