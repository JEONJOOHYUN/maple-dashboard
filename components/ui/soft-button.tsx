import { Button as ButtonPrimitive } from "@base-ui/react/button";

/**
 * A plain <button> that keeps the focus when it turns off (Base UI `focusableWhenDisabled`: aria-disabled + presses
 * ignored, no native `disabled`). A native `disabled` on the button just pressed (a stepper at its end, a form while
 * it sends, a "saved" button) drops the focus to the page (a11y audit 2026-12-05 #1 · #2). Styles keep `disabled:`:
 * globals.css makes that variant match `[data-disabled]` too.
 */
export function SoftButton({ focusableWhenDisabled = true, ...props }: ButtonPrimitive.Props) {
  return <ButtonPrimitive focusableWhenDisabled={focusableWhenDisabled} {...props} />;
}
