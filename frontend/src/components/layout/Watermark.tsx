/**
 * src/components/layout/Watermark.tsx
 *
 * Xovo Systems watermark displayed in the bottom-right corner of every
 * dashboard page. Non-interactive, very subtle — should not distract from
 * the admin console content.
 */

/**
 * Watermark component.
 * Renders a fixed-position "Xovo Systems" label at the bottom-right of the viewport.
 * `select-none` prevents accidental text selection; `pointer-events-none` ensures
 * it never intercepts clicks on underlying UI elements.
 */
export default function Watermark() {
  return (
    <span
      className="fixed bottom-3 right-4 text-[11px] text-gray-400 opacity-40
                 select-none pointer-events-none z-50"
      aria-hidden="true"   // Hidden from screen readers — purely decorative
    >
      Xovo Systems
    </span>
  );
}
