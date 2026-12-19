# Home on desktop: a more immersive experience

Frozen spec for `app/frontend/src/pages/Home.tsx` on desktop (`lg`, 1024 px and up, and only with a fine pointer where noted).
Mobile and tablet below `lg` keep exactly today's layout and behaviour.
It builds on `tasks/home-motion.md` (intro, hero entrance, scroll reveals), which is already implemented and must keep working.

The problem today on a 1440 px screen: the hero is a plain two-column block with a small photo and nothing that reacts to the visitor; "¿Qué necesitas hoy?" is nine identical squares in a 3x3 grid, about 1,300 px of monotony; "Destacados" cuts the last card at the edge with no affordance; the category list is static.
The intent: the page should feel alive and deep, like a premium wellness brand, while staying calm, readable and fast.

## Hard constraints

- Same as `tasks/home-motion.md`: animejs v4 only, no new dependencies, everything in `createScope` and reverted, only `transform`, `opacity`, `clip-path`, SVG stroke and CSS custom properties are animated, initial hidden states set from JavaScript, colors from `tailwind.config.ts`.
- Pointer effects only when `matchMedia("(hover: hover) and (pointer: fine)")` matches; scroll and layout changes only at `lg` and up (use `matchMedia("(min-width: 1024px)")` and react to changes).
- With `usePrefersReducedMotion()`: no pointer effects, no pinned horizontal scroll, no marquee motion. Every section is shown as a normal, fully visible static layout (the desktop layouts below may still apply, without motion).
- Do not change `ServicesStory.tsx`, `KefirPromo.tsx` or the intro.
- Keyboard and screen reader access is preserved: every link and button keeps its focus order and visible focus ring; decorative layers are `aria-hidden`; the pinned gallery's links stay reachable by Tab, and focusing one scrolls it into view.
- No horizontal page scroll at any width from 360 px to 1920 px.
- `npm run lint`, `npm test`, `npm run build` pass; the main chunk gzip grows by at most 12 KB more than today.

## 1. Hero, full screen with depth (`lg` and up)

- The hero section fills the viewport below the header (`min-h-[calc(100svh-64px)]`), content vertically centered.
- Headline at `lg` grows to about 72 px and at `xl` to about 84 px (add `display` sizes to Tailwind if needed), still Playfair, `forest`.
- The hero image becomes a large rounded frame on the right, about 46 % of the width and 72 svh tall, `object-cover`, keeping today's capsule-to-frame opening and scroll parallax.
- Depth layers, all decorative and `aria-hidden`:
  - Two or three soft blurred blobs (`leaf` and `sage`, low opacity, `blur-3xl`) behind the content.
  - Three small capsule shapes (rounded pills in `paper` with a `line` border, and one in `leaf` at 20 % opacity), floating around the image at different depths with a slow idle bob (6 to 9 s loops).
- Pointer parallax (fine pointer only): as the pointer moves over the hero, the image frame shifts up to 12 px, the capsules up to 24 to 40 px depending on depth, the blobs up to 30 px, all easing toward the target (lerp in a `requestAnimationFrame` loop, or animejs with a short duration) and returning to rest when the pointer leaves. The image also tilts up to 3 degrees in 3D (`perspective` on the parent).
- A soft spotlight follows the pointer over the hero: a radial gradient driven by `--x` and `--y` custom properties, very subtle (`paper` at about 50 % opacity over the sage background).
- A small "Desliza" scroll cue at the bottom center: a thin capsule outline with a dot moving down in a loop; hidden once the page scrolls past 40 px.

## 2. A marquee band after the hero (`lg` and up)

- A full-width band between the hero and "Así te acompañamos": one line of large Playfair text (about 96 px) in outline style (`-webkit-text-stroke: 1px` in `forest`, transparent fill), with alternating items filled in `leaf`: "Natural · Registro INVIMA · Asesor con IA · Pedidos por WhatsApp ·", repeated to fill twice the width.
- It drifts left slowly on its own (about 40 s per loop) and its speed and direction follow scroll velocity: scrolling down speeds it up leftward, scrolling up nudges it rightward, then it eases back to the idle speed.
- Duplicate the content for a seamless loop; the band is `aria-hidden` and has a visually hidden sentence with the same items for screen readers.

## 3. "¿Qué necesitas hoy?" as a pinned horizontal gallery (`lg` and up)

- The section becomes tall (its height is computed from the track width) with a sticky inner viewport of `100svh`, in the same pattern as `ServicesStory`.
- Inside, the heading and a short line ("Elige por cómo te sientes") sit on the left, and a horizontal track of the need cards moves from right to left as the page scrolls vertically, using `onScroll` with `sync` on a timeline that animates the track's `translateX`.
- Cards are tall portraits (about 300 x 420 px), rounded `tile`, image filling the card, with the name and product count over a bottom gradient in `paper` text. Alternate cards are offset vertically by 40 px for rhythm.
- While the track moves, each card's image shifts slightly against the card (inner parallax of about 8 %), and cards scale from 0.94 to 1 as they approach the center of the viewport.
- Hover (fine pointer): the image zooms to 1.06, the card lifts 6 px, and a small "Ver productos" pill with an arrow slides up.
- A thin progress bar under the track shows how far the gallery has moved.
- Data loads asynchronously; the track and section height must be measured after the cards mount and on resize.
- Below `lg` or with reduced motion: today's grid, unchanged.

## 4. Destacados (`lg` and up)

- The row keeps native horizontal scrolling, plus:
  - Previous and next round buttons at the top right of the section, which scroll by one card width with smooth behaviour and disable at the ends.
  - Drag to scroll with the mouse (pointer events, with a small threshold so clicks on cards still work), with the cursor `grab` and `grabbing`.
  - Fade masks on the left and right edges (`mask-image` linear gradient) that appear only when there is more content in that direction.
- Cards get a gentle 3D tilt on hover (up to 4 degrees, following the pointer inside the card) and the add button scales in slightly.

## 5. Explora por categoría (`lg` and up)

- Each row shows a large index number on the left (`01`, `02`, ... in Playfair, `line` color, about 40 px) that turns `leaf` on hover.
- Hover (fine pointer): a `sage` fill sweeps in from the left behind the row (`scaleX` 0 to 1, `origin-left`), the name shifts 12 px right, and an arrow appears at the end of the row, replacing the product count, which moves next to the tagline.
- Keep the existing scroll reveal (line drawing in).

## 6. Pointer follower (desktop, fine pointer, whole home page)

- A small 10 px `forest` dot follows the pointer with a slight lag (lerp), and a 36 px `leaf` ring follows it with more lag; the native cursor stays visible.
- Over links and buttons, the ring grows to 56 px and fills with `leaf` at 15 % opacity; over the need gallery it shows the word "Arrastra" or "Ver" inside in small text.
- It hides when the pointer leaves the window, while typing in an input, and while the intro or the advisor drawer is open.
- Mounted only on the home page; `pointer-events: none`; `aria-hidden`.

## 7. Tests

- A test that below `lg` (mock `matchMedia`) the needs section renders the grid and no pinned track.
- A test that with reduced motion at `lg` everything in the hero, the needs and the categories is visible and no pointer follower is rendered.
- Existing tests keep passing.

## 8. Done means

- All checks above pass.
- Screenshots at 1440 x 900 and 1920 x 1080 of the hero (pointer at rest and moved to a corner), the marquee, the needs gallery at three scroll positions, Destacados with the controls, and a hovered category row; plus 390 x 844 proving mobile is unchanged.
- A short summary of files changed and any deviation from this spec, with the reason.
