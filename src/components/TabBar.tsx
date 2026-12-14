"use client";

// The bar at the bottom, as liquid glass: a drop of glass sits under the chosen page. Tapping
// another page sends the drop there on a spring; it stretches with its speed and settles.
// Pressing and sliding along the bar lifts the drop and carries it after the finger; letting
// go sends it, with the speed it had, to the page beneath it. Only transform and opacity move.
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { advance, FOLLOW, glide, GLIDE_FPS, lensStyles, restingPose, type Pose } from "./lens-glide";
import { PixelIcon } from "./PixelIcon";
import { currentItem, NAV, PRIMARY, SECONDARY, type NavItem } from "./navigation";
import { sectionStyle } from "./section";

/** A finger has to move this far along the bar before it carries the drop. */
const DRAG_THRESHOLD_PX = 10;

function reducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Following a finger: worked out frame by frame. */
type Follow = { pose: Pose; target: number; frame: number; last: number };
/** A glide handed to the browser: its poses, when it started and the running animations. */
type Glide = { poses: Pose[]; target: number; start: number; animations: Animation[]; done: boolean };

/**
 * The drop under the chosen slot (`index`) and dragging it along the slots from `range[0]` to
 * `range[1]`. `onPick` gets the slot it was let go on.
 *
 * Smoothness: the motion is one spring, whatever the drop does (lens-glide.ts). A glide (a tap,
 * letting go) is worked out in advance and played by the browser as an animation, so it runs on
 * even while the new page is being built. A new target starts the next glide from where the
 * drop is and how fast it moves, so it never jumps. At rest CSS (`--i`) holds the place and
 * nothing runs. The bar is measured only when a motion starts, never per frame.
 */
function useLiquidLens(index: number, range: [number, number], onPick: (slot: number) => void) {
  const track = useRef<HTMLDivElement>(null);
  const lens = useRef<HTMLSpanElement>(null);
  const body = useRef<HTMLSpanElement>(null);
  const shine = useRef<HTMLSpanElement>(null);
  /** The slot the drop rests on when nothing moves. */
  const resting = useRef(index);
  const follow = useRef<Follow | null>(null);
  const gliding = useRef<Glide | null>(null);
  const pitch = useRef(0);
  const drag = useRef<{ id: number; x: number; active: boolean; under: number; left: number } | null>(null);
  const [under, setUnder] = useState<number | null>(null);

  function measure(): number {
    const el = track.current;
    const slot = el?.querySelector<HTMLElement>("[data-slot]");
    if (!el || !slot) return pitch.current;
    pitch.current = slot.offsetWidth + (parseFloat(getComputedStyle(el).columnGap) || 0);
    return pitch.current;
  }

  function paint(pose: Pose) {
    const s = lensStyles(pose);
    if (lens.current) lens.current.style.transform = s.lens;
    if (body.current) body.current.style.transform = s.body;
    if (shine.current) shine.current.style.opacity = s.shine;
  }

  function clearInline() {
    for (const el of [lens.current, body.current, shine.current]) {
      el?.style.removeProperty("transform");
      el?.style.removeProperty("opacity");
    }
  }

  /** Where the drop is now and how it moves. */
  function poseNow(): Pose {
    const f = follow.current;
    if (f) return { ...f.pose };
    const g = gliding.current;
    if (g) {
      const i = Math.floor(((performance.now() - g.start) / 1000) * GLIDE_FPS);
      return { ...g.poses[Math.min(g.poses.length - 1, Math.max(0, i))]! };
    }
    return restingPose(resting.current * pitch.current);
  }

  function stopGlide() {
    const g = gliding.current;
    gliding.current = null;
    for (const a of g?.animations ?? []) a.cancel();
  }

  function stopFollow() {
    if (follow.current) cancelAnimationFrame(follow.current.frame);
    follow.current = null;
  }

  /** Back to rest: nothing runs, CSS holds the drop on its slot. */
  function rest() {
    stopFollow();
    stopGlide();
    clearInline();
    lens.current?.removeAttribute("data-lifted");
  }

  /** Hands the glide from `from` to `target` to the browser. */
  function startGlide(from: Pose, target: number) {
    stopFollow();
    stopGlide();
    const poses = glide(from, target);
    const styles = poses.map(lensStyles);
    const timing: KeyframeAnimationOptions = { duration: ((poses.length - 1) * 1000) / GLIDE_FPS, easing: "linear", fill: "forwards" };
    const parts: [HTMLElement | null, Keyframe[]][] = [
      [lens.current, styles.map((s) => ({ transform: s.lens }))],
      [body.current, styles.map((s) => ({ transform: s.body }))],
      [shine.current, styles.map((s) => ({ opacity: s.shine }))],
    ];
    const animations = parts.flatMap(([el, frames]) => (el && typeof el.animate === "function" ? [el.animate(frames, timing)] : []));
    if (animations.length < parts.length) {
      for (const a of animations) a.cancel();
      rest();
      return;
    }
    const g: Glide = { poses, target, start: performance.now(), animations, done: false };
    gliding.current = g;
    // Held at its end (fill) until CSS holds the same place: after letting go on another page,
    // that is only once the page has changed, which can take longer than the glide.
    void animations[0]!.finished.then(
      () => {
        g.done = true;
        if (gliding.current === g && target === resting.current * pitch.current) rest();
      },
      () => {},
    );
  }

  function tick(now: number) {
    const f = follow.current;
    if (!f) return;
    // A frame can come late (a page rendering); the spring is stepped in small pieces anyway.
    advance(f.pose, f.target, 1, FOLLOW, Math.min(0.05, (now - f.last) / 1000));
    f.last = now;
    paint(f.pose);
    f.frame = requestAnimationFrame(tick);
  }

  /** Starts following the finger from wherever the drop is now. */
  function following(): Follow {
    let f = follow.current;
    if (!f) {
      const pose = poseNow();
      stopGlide();
      paint(pose);
      f = { pose, target: pose.x, frame: 0, last: performance.now() };
      follow.current = f;
      f.frame = requestAnimationFrame(tick);
    }
    return f;
  }

  // A new chosen slot: the drop glides there from where it is, keeping its speed.
  useEffect(() => {
    const from = resting.current;
    resting.current = index;
    if (drag.current?.active || (from === index && !gliding.current && !follow.current)) return;
    // Hidden bar (the other screen size) or less motion wanted: CSS just puts it there.
    if (reducedMotion() || measure() === 0) {
      rest();
      return;
    }
    const target = index * pitch.current;
    // Let go over this slot: already on its way (or there, waiting for the page).
    if (gliding.current?.target === target) {
      if (gliding.current.done) rest();
      return;
    }
    const pose = gliding.current || follow.current ? poseNow() : restingPose(from * pitch.current);
    startGlide(pose, target);
    // Only a new slot starts a motion; the helpers read refs, so they need not be dependencies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  useEffect(
    () => () => {
      stopFollow();
      stopGlide();
    },
    [],
  );

  function fingerX(clientX: number, left: number): number {
    const p = pitch.current;
    return Math.min(range[1] * p, Math.max(range[0] * p, clientX - left - p / 2));
  }

  function slotAt(x: number): number {
    return Math.round(x / (pitch.current || 1));
  }

  /** Ends a drag; the drop glides, with the speed it had, to `slot` (or the slot under it). */
  function release(slot?: number): number | null {
    const d = drag.current;
    drag.current = null;
    setUnder(null);
    if (!d?.active) return null;
    lens.current?.removeAttribute("data-lifted");
    const to = slot ?? d.under;
    if (reducedMotion()) rest();
    else startGlide(poseNow(), to * pitch.current);
    return d.under;
  }

  const handlers = {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      drag.current = { id: event.pointerId, x: event.clientX, active: false, under: index, left: 0 };
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      const d = drag.current;
      if (!d || d.id !== event.pointerId) return;
      // A mouse keeps its pointer id and moves without a button pressed: if the button was let
      // go somewhere the bar did not hear it (outside it, before the drag began), the drag is
      // over. Without this the drop would follow the bare mouse.
      if (event.pointerType === "mouse" && (event.buttons & 1) === 0) {
        release(resting.current);
        return;
      }
      if (!d.active) {
        if (Math.abs(event.clientX - d.x) < DRAG_THRESHOLD_PX) return;
        d.active = true;
        // From now on the bar gets the pointer, so letting go does not also click a link.
        event.currentTarget.setPointerCapture(event.pointerId);
        // Measured once per drag: the bar does not move while the finger is on it.
        measure();
        d.left = track.current!.getBoundingClientRect().left;
        lens.current?.setAttribute("data-lifted", "true");
        if (reducedMotion()) stopGlide();
      }
      const x = fingerX(event.clientX, d.left);
      if (reducedMotion()) {
        if (lens.current) lens.current.style.transform = `translate3d(${x}px, 0, 0)`;
      } else {
        following().target = x;
      }
      const slot = slotAt(x);
      if (slot !== d.under) {
        d.under = slot;
        setUnder(slot);
      }
    },
    onPointerUp(event: PointerEvent<HTMLElement>) {
      const d = drag.current;
      if (!d || d.id !== event.pointerId) return;
      const slot = release();
      if (slot !== null) onPick(slot);
    },
    // Ends a drag without choosing: the drop goes back to its slot.
    onPointerCancel(event: PointerEvent<HTMLElement>) {
      if (drag.current?.id === event.pointerId) release(resting.current);
    },
    // The browser took the pointer away (window lost focus, a dialog …) before it was let go.
    onLostPointerCapture(event: PointerEvent<HTMLElement>) {
      // Only the bar's own capture counts. On touch the browser first captures the finger on the icon that was
      // touched; when setPointerCapture moves it to the bar, the icon reports losing it, and that event bubbles
      // up here – without this check every drag with a finger was cancelled right away.
      if (event.target !== event.currentTarget) return;
      if (drag.current?.id === event.pointerId) release(resting.current);
    },
  };

  return { track, lens, body, shine, under, handlers };
}

/**
 * Remembers a tapped slot until the page has changed, so the drop moves at once. Forgotten as
 * soon as the page changes: otherwise «Zurück» to the page it was tapped on would bring the
 * old tap back and the drop would stay on the page that was left.
 */
function useChosen(routeIndex: number) {
  const pathname = usePathname();
  const [tapped, setTapped] = useState<{ from: string; index: number } | null>(null);
  if (tapped && tapped.from !== pathname) setTapped(null);
  const chosen = tapped && tapped.from === pathname ? tapped.index : routeIndex;
  return { chosen, choose: (index: number) => setTapped({ from: pathname, index }) };
}

/**
 * Changes the page after the next frame: the drop's glide is then on screen, played by the
 * browser, before building the new page holds up everything else (on a phone that takes a
 * moment, and the drop would wait for it).
 */
function pushAfterFrame(router: ReturnType<typeof useRouter>, href: string) {
  requestAnimationFrame(() => setTimeout(() => router.push(href), 0));
}

type SpanRef = React.Ref<HTMLSpanElement>;

function Lens({ index, item, lensRef, bodyRef, shineRef }: { index: number; item: NavItem; lensRef: SpanRef; bodyRef: SpanRef; shineRef: SpanRef }) {
  return (
    <span ref={lensRef} aria-hidden className="tab-lens" style={{ "--i": index, ...sectionStyle(item.section) } as CSSProperties}>
      <span ref={bodyRef} className="tab-lens-body">
        <span ref={shineRef} className="tab-lens-shine" />
      </span>
    </span>
  );
}

function TabLink({
  item,
  current,
  on,
  under,
  onTap,
  className = "",
  style,
  full = false,
  away = false,
}: {
  item: NavItem;
  current: NavItem;
  on: boolean;
  under: boolean;
  onTap: () => void;
  className?: string;
  style?: CSSProperties;
  /** Room for the full name (wide bar). */
  full?: boolean;
  /** Slid out of view on the phone: not focusable and not read out. */
  away?: boolean;
}) {
  const router = useRouter();
  return (
    <Link
      href={item.href}
      data-slot
      draggable={false}
      aria-current={item === current ? "page" : undefined}
      data-on={on}
      data-under={under}
      onClick={onTap}
      // A plain tap: the page changes a frame later (pushAfterFrame). Cmd-click and the like
      // never get here and open a new tab as usual.
      onNavigate={(event) => {
        event.preventDefault();
        pushAfterFrame(router, item.href);
      }}
      inert={away}
      style={{ ...sectionStyle(item.section), ...style }}
      className={`tab-item ${className}`}
    >
      <PixelIcon name={item.icon} className="h-[25px] w-[25px]" />
      <span className="whitespace-nowrap">{full ? item.label : item.short}</span>
    </Link>
  );
}

/** Slot of «Mehr» on the phone: four main pages, «Mehr», then the four other pages. */
const MORE = PRIMARY.length;
const PHONE_SLOTS: (NavItem | "more")[] = [...PRIMARY, "more", ...SECONDARY];

/**
 * The bar on a phone. Five slots show at a time on a track of nine. «Mehr» slides the track to
 * the left: the button moves to the left edge and the other pages follow it in from the right.
 */
function PhoneTabBar({ current }: { current: NavItem }) {
  const router = useRouter();
  const [open, setOpen] = useState(!current.primary);
  // Open when the page belongs to the «more» group; follow when another link changes the group.
  const [group, setGroup] = useState(current.primary);
  if (group !== current.primary) {
    setGroup(current.primary);
    setOpen(!current.primary);
  }
  const { chosen, choose } = useChosen(PHONE_SLOTS.indexOf(current));
  // The drop waits on «Mehr» while the chosen page is on the hidden side of the track.
  const lensIndex = open ? (chosen > MORE ? chosen : MORE) : chosen < MORE ? chosen : MORE;
  const lensItem = PHONE_SLOTS[lensIndex] === "more" ? current : (PHONE_SLOTS[lensIndex] as NavItem);

  const pick = (slot: number) => {
    const target = PHONE_SLOTS[slot];
    if (!target) return;
    if (target === "more") {
      setOpen((o) => !o);
      return;
    }
    choose(slot);
    if (target !== current) pushAfterFrame(router, target.href);
  };
  const { track, lens, body, shine, under, handlers } = useLiquidLens(lensIndex, open ? [MORE, MORE + SECONDARY.length] : [0, MORE], pick);

  return (
    // Its own name: the page never covers the bar. Only one bar shows at a time.
    <div className="glass tabbar pointer-events-auto md:hidden" {...handlers}>
      <div className="tab-viewport" style={{ width: "calc(5 * var(--slot) + 4 * var(--gap))" }}>
        <div ref={track} id="tab-more-pages" className="tab-track" data-open={open}>
          <Lens index={lensIndex} item={lensItem} lensRef={lens} bodyRef={body} shineRef={shine} />
          {PRIMARY.map((item, i) => (
            <TabLink
              key={item.href}
              item={item}
              current={current}
              on={lensIndex === i}
              under={under === i}
              onTap={() => choose(i)}
              away={open}
              className="tab-leaving"
              style={{ transitionDelay: open ? `${i * 25}ms` : `${(PRIMARY.length - i) * 35}ms` }}
            />
          ))}
          <button
            type="button"
            data-slot
            // Named by its visible text «Mehr»; aria-expanded tells whether the other pages show.
            aria-expanded={open}
            aria-controls="tab-more-pages"
            data-on={lensIndex === MORE}
            data-under={under === MORE}
            onClick={() => setOpen((o) => !o)}
            style={sectionStyle(current.section)}
            className="tab-item"
          >
            {/* The four tiles turn into an arrow pointing back. */}
            <span className="relative h-[25px] w-[25px]">
              <span className={`tab-icon-swap absolute inset-0 ${open ? "scale-50 rotate-90 opacity-0" : ""}`}>
                <PixelIcon name="more" className="h-[25px] w-[25px]" />
              </span>
              <span className={`tab-icon-swap absolute inset-0 ${open ? "" : "scale-50 -rotate-90 opacity-0"}`}>
                <PixelIcon name="less" className="h-[25px] w-[25px]" />
              </span>
            </span>
            <span>Mehr</span>
          </button>
          {SECONDARY.map((item, i) => (
            <TabLink
              key={item.href}
              item={item}
              current={current}
              on={lensIndex === MORE + 1 + i}
              under={under === MORE + 1 + i}
              onTap={() => choose(MORE + 1 + i)}
              away={!open}
              className="tab-following"
              style={{ transitionDelay: open ? `${60 + i * 55}ms` : "0ms", "--follow": `${(i + 1) * 18}px` } as CSSProperties}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

/** From tablet width all eight pages fit in the bar. */
function WideTabBar({ current }: { current: NavItem }) {
  const router = useRouter();
  const { chosen, choose } = useChosen(NAV.indexOf(current));
  const pick = (slot: number) => {
    const target = NAV[slot];
    if (!target) return;
    choose(slot);
    if (target !== current) pushAfterFrame(router, target.href);
  };
  const { track, lens, body, shine, under, handlers } = useLiquidLens(chosen, [0, NAV.length - 1], pick);
  return (
    <div className="glass tabbar pointer-events-auto hidden md:block" {...handlers}>
      <div className="tab-viewport">
        <div ref={track} className="tab-track">
          <Lens index={chosen} item={NAV[chosen] ?? current} lensRef={lens} bodyRef={body} shineRef={shine} />
          {NAV.map((item, i) => (
            <TabLink key={item.href} item={item} current={current} on={chosen === i} under={under === i} onTap={() => choose(i)} full />
          ))}
        </div>
      </div>
    </div>
  );
}

export function TabBar() {
  const current = currentItem(usePathname());
  return (
    <nav
      aria-label="Hauptnavigation"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex justify-center"
      style={{
        paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))",
        // Sideways the notch is on the left or right.
        paddingLeft: "max(0.75rem, env(safe-area-inset-left))",
        paddingRight: "max(0.75rem, env(safe-area-inset-right))",
      }}
    >
      <PhoneTabBar current={current} />
      <WideTabBar current={current} />
    </nav>
  );
}
