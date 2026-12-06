# @polyforge/engine-input

Keyboard, mouse, touch (Pointer Events), gamepad and virtual (on-screen UI)
input, unified into semantic game actions. Implements the SDK `InputService`
contract (docs/CONTRACT.md §2).

```ts
import { createInput } from '@polyforge/engine-input';

const input = createInput({ element: stageElement, bindings: def.input });
// per fixed step, in this order (the runtime does this for you):
input.beginStep();
game.step(dt); // reads input.isDown / pressed / axis / pointer
input.endStep(); // clears edge flags
```

## Binding tables

A binding table maps **action names** to devices. All fields are optional and
combine freely; an action is down while _any_ of its devices holds it.

```ts
const bindings: InputBindings = {
  jump: { keys: ['Space'], mouse: [0], gamepad: ['a'] },
  fire: { keys: ['KeyJ'], mouse: [2], gamepad: ['rt'] },
  move: {
    axis: {
      positive: ['KeyD', 'ArrowRight'],
      negative: ['KeyA', 'ArrowLeft'],
      gamepadAxis: 'left-x',
      invert: false,
    },
  },
  aim: { axis: { gamepadAxis: 'right-y', invert: true } },
};
```

| Field                             | Values                                                                                                                                                                                |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `keys`                            | `KeyboardEvent.code` values (`KeyA`, `Space`, `ArrowLeft`, `Digit1`, `ShiftLeft`, …) — the physical key, not the character. Full list: MDN "KeyboardEvent.code".                      |
| `mouse`                           | Button numbers: `0` left, `1` middle, `2` right.                                                                                                                                      |
| `gamepad`                         | Standard-layout buttons: `a` `b` `x` `y` `lb` `rb` `lt` `rt` `back` `start` `ls` `rs` `dpad-up` `dpad-down` `dpad-left` `dpad-right`. Triggers count as down past half analog travel. |
| `axis.negative` / `axis.positive` | Key codes giving −1 / +1 while held.                                                                                                                                                  |
| `axis.gamepadAxis`                | `left-x` `left-y` `right-x` `right-y` (standard mapping).                                                                                                                             |
| `axis.invert`                     | Flips the sign of the gamepad axis only.                                                                                                                                              |

## Pressed and the input buffer

`pressed(action, bufferSeconds)` matches `createMockInput` in
`@polyforge/game-sdk/testing` exactly:

- The press is reported (returns `true`) on **every call inside the step it
  happened in**, and the flag is cleared by `endStep()` — not by this call.
- If nobody asked during that step, the press stays **buffered** for
  `bufferSeconds` (default `0`) and can be reported **once** afterwards. This is
  what lets a jump pressed 2 frames before landing still fire.
- A press that was already reported never "revives" from the buffer.
- Gamepad presses are edge-detected when `beginStep()` polls the pads (once per
  fixed step, not per rendered frame).

```ts
step(dt) {
  if (input.pressed('jump', 0.1)) this.jump();   // 100 ms buffer
  if (input.isDown('move')) this.walk();
}
```

## Pointer

`pointer()` returns one live `PointerState` (mouse and touch unified through
Pointer Events, multi-touch tracked per `pointerId`; the exposed pointer is the
most recently pressed one):

- `x` / `y` — NDC, −1..1, **y up**, relative to the element.
- `px` / `py` — CSS pixels relative to the element.
- `dx` / `dy` — movement since the previous step (cleared by `endStep`).
- `down` — any pointer held; `dragging` — down and moved more than 3 px.
- `justDown` / `justUp` — true only in the first step after the transition.
- `locked` — pointer lock active; while locked, movement comes from
  `movementX/Y`.

`requestPointerLock()` returns a Promise (resolves on `pointerlockchange`,
rejects on `pointerlockerror` or after 2 s); `exitPointerLock()` releases.

## Virtual input (touch controls)

On-screen controls rendered by the UI kit drive the same actions:

```ts
// A fire button:
button.addEventListener('pointerdown', () => input.virtual.set('fire', true));
button.addEventListener('pointerup', () => input.virtual.set('fire', false));
// A stick (per frame):
input.virtual.setAxis('move', stickValueX); // -1..1, added to physical input, clamped
```

Declare the actions the stick drives as `axis` bindings (the `gamepadAxis`
field is optional) so keyboard/gamepad and the on-screen stick add up.

## Behaviour notes

- Keys typed into `input` / `textarea` / `select` / `contenteditable` targets
  are ignored; chords with Ctrl / Meta / Alt are never intercepted.
- Only **bound** page-scrolling keys (Space, arrows, PageUp/Down, Home/End) get
  `preventDefault()`.
- `keydown` `repeat` events are ignored.
- Window blur or a hidden tab releases every held action (no stuck keys); a
  still-held gamepad trigger does not re-fire on refocus.
- Gamepad sticks get a 0.15 **radial** deadzone, rescaled to full travel.
- `isTouch()` is true on coarse-pointer devices or once a touch input was seen.
- `setBindings()` swaps the table (mount/rebind); `dispose()` removes every
  listener.

Give the game canvas `touch-action: none` in CSS so touch drags do not scroll
the page — the input service does not call `preventDefault()` on touch.
