# Home first impression: cinematic intro and motion

Frozen spec for the home page (`app/frontend/src/pages/Home.tsx`) at `saludinteligente.lat`.
The goal is a memorable first impression in the spirit of the Elite Intel intro (`~/wsp/projects/APIS/eliteSystem/externalAPI/APIElite-Intel/app/frontend/src/experience/Intro.tsx`): a short logo preloader with a counter (Essentia Safari), a liquid fill (Hydroflow), and a cinematic reveal onto the hero (Rev Video).
It must stay fast, accessible and on brand: calm, natural, trustworthy, not flashy.

## Hard constraints

- Use **animejs v4** (already a dependency, see `src/components/ServicesStory.tsx` for the house style: `createScope`, `createTimeline`, `onScroll`, `utils`, `svg.createDrawable` if useful). Add no new dependencies.
- Every animation lives in a `createScope({ root })` and is reverted on unmount.
- Animate only `transform`, `opacity`, `clip-path` and SVG stroke properties. No layout-affecting properties.
- Initial hidden states are set from JavaScript, never in CSS, so the page is fully visible if scripts fail.
- `usePrefersReducedMotion()` from `src/lib/motion.ts`: with reduced motion there is no intro and every element is shown in its final state at once. Nothing may stay hidden.
- Do not change `ServicesStory.tsx` or `KefirPromo.tsx` behaviour.
- UI copy stays in neutral Spanish, matching the site.
- Colors only from `tailwind.config.ts` (`paper`, `sage`, `ink`, `muted`, `line`, `forest`, `leaf`), plus the logo blue `#1E6FD9` and logo green `#2BB673` for the mark strokes only.
- Works at 360 px width with no horizontal scroll, and on desktop.
- `npm run lint`, `npx tsc -b` (or the project's typecheck) and `npm test` must pass; `npm run build` must succeed.

## 1. Intro (new `src/experience/Intro.tsx`)

About 2.8 s, once per browser session, then it unmounts.

1. Full-screen fixed layer, `bg-paper`, above everything (`z-index` over the header and the advisor button).
2. Center: a vertical capsule outline (rounded pill, about 3:5, height about 42 svh, max 360 px) draws in with a stroke animation (0 to 0.6 s).
3. Inside the capsule, a `leaf` liquid rises from the bottom to about 88 % (0.2 to 1.9 s). Its surface is a gentle SVG sine wave that drifts sideways in a loop, so it reads as liquid. Clip the liquid to the capsule.
4. Over the capsule, a line-art version of the logo mark draws in (0.5 to 1.5 s). The mark is a heart whose left half is a blue stroke with a medical cross, and whose right half is a green brain-like lobe with three or four short circuit traces ending in small nodes. Draw it as simple SVG paths with `pathLength=1` and animate `strokeDashoffset` from 1 to 0. The nodes pop in with a slight overshoot at the end. Keep it stylised; it does not need to match the bitmap logo exactly. The real logo is `public/media/site/logo-mark.webp` for reference.
5. Below the capsule, the wordmark "Salud Inteligente" in `font-display`: each letter rises from its own overflow mask, staggered (0.7 to 1.4 s). "Inteligente" is in `leaf`, "Salud" in `forest`.
6. Bottom right: a small counter `000` to `100` in `font-sans` tabular numbers, synced with the liquid. Bottom left: a thin `line` progress bar scaling from 0 to 1 over the same span.
7. At about 1.9 s the reveal: the capsule becomes an iris. A capsule-shaped hole in the paper layer (SVG mask, the same shape as the capsule) scales up from the capsule size until it clears the viewport corners (about 0.9 s, ease in). The mark, wordmark, counter and bar fade out during the first half of it. The hero is visible through the growing hole.
8. Skip: a "Saltar intro" button (bottom center, visible, focusable), the Escape key, or a click anywhere on the layer finish the reveal in about 0.4 s.
9. While it plays, the page does not scroll behind it (block `wheel` and `touchmove` on the layer) and focus is not trapped.
10. Policy in `src/experience/introPolicy.ts`, the same as Elite's: `shouldPlayIntro(reducedMotion)` is false with reduced motion or when `sessionStorage["si:intro:seen"] === "1"`; storage errors mean "play". `rememberIntroSeen()` sets the key, swallowing errors.
11. Signal in `src/lib/introSignal.ts`: `markIntroPlaying()`, `markIntroDone()`, `isIntroPlaying()`, and a `si-intro-done` window event. `CookieConsent` waits until the intro is done before it appears, so the two never overlap.
12. `Intro` takes `{ reducedMotion, onReveal }`. `onReveal` fires when the iris starts opening, or immediately when the intro does not play. Mount it from `Home.tsx`, not from the layout, so other pages never show it.

## 2. Hero entrance (in `Home.tsx`, starting at `onReveal`)

- Headline: split into words, each in an overflow mask, rising from 110 % with a stagger of about 60 ms (`outExpo` or similar, 0.9 s). Keep the full sentence readable to screen readers: put `aria-label` with the full text on the `h1` and `aria-hidden` on the word spans, or keep plain text in a visually hidden span.
- Paragraph: fades up 16 px, starting 0.25 s after the headline.
- Form: fades up and scales from 0.97, then the chips stagger in.
- Hero image: its frame opens from a centered capsule (`clip-path: inset(... round 9999px)`) to the full rounded tile, while the image scales from 1.15 to 1 (about 1.4 s). This echoes the intro capsule.
- On scroll, the hero image drifts up slightly (parallax, about -8 % over the hero's scroll span) using `onScroll` with `sync`.
- Before `onReveal`, the hero elements are held in their hidden states, so nothing flashes behind the intro.

## 3. Scroll reveals for the rest of the home page

A small reusable hook, for example `src/experience/useReveal.ts`, triggered once per element as it enters the viewport (`onScroll` with `enter: "bottom-=10% top"` or an `IntersectionObserver`; use whichever is cleaner):

- Section headings ("¿Qué necesitas hoy?", "Destacados", "Explora por categoría"): mask rise.
- Need tiles: fade up 24 px with a small stagger by position; the image inside scales from 1.08 to 1.
- Destacados row: cards slide in from 40 px to the right with a stagger.
- Category rows: the bottom border draws from left to right (`scaleX` 0 to 1 on a pseudo or an extra 1 px element, `origin-left`), then the text fades in.
- Data loads asynchronously: reveals must also run for elements that mount after the query resolves.

## 4. Tests

- `introPolicy`: plays on first visit, not after `rememberIntroSeen()`, never with reduced motion, plays when storage throws.
- `Intro`: with reduced motion it renders nothing and calls `onReveal` once; the skip button calls `onReveal` and removes the layer (fake timers or animejs mocked as needed).
- `Home` with reduced motion: the headline text, the form and the chips are visible and not left with `opacity: 0`.
- Existing tests keep passing.

## 5. Done means

- All checks above pass.
- `npm run build` succeeds and the gzip size of the main JS chunk does not grow by more than 15 KB.
- A short summary of the files changed and any deviation from this spec, with the reason.
