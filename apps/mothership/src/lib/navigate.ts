import { sameDepartment } from "./paths";

export type TransitionKind = "wipe" | "doors" | "glass" | "fade" | "fast";

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function kindFor(fromPath: string, toPath: string, reduced: boolean): TransitionKind {
  if (reduced) return "fade";
  if (sameDepartment(fromPath, toPath)) return "fast";
  const fromHome = fromPath === "/" || fromPath === "";
  const toHome = toPath === "/" || toPath === "";
  if (fromHome || toHome) return "doors";
  const music = ["/rooms/music", "/rooms/jukebox", "/rooms/mastering", "/rooms/album", "/rooms/dojo", "/rooms/visualizer"];
  if (music.some((p) => fromPath.startsWith(p)) && music.some((p) => toPath.startsWith(p))) {
    return "glass";
  }
  return "wipe";
}

export function durationMs(kind: TransitionKind): number {
  if (kind === "fade" || kind === "fast") return 150;
  if (kind === "doors") return 700;
  return 480;
}

export async function navigateWithTransition(
  router: { push: (href: string) => void },
  href: string,
  fromPath: string,
): Promise<void> {
  if (href === fromPath) return;
  const reduced = prefersReducedMotion();
  const kind = kindFor(fromPath, href, reduced);
  const vessel = document.querySelector(".vessel");
  const ms = durationMs(kind);

  const run = () => {
    router.push(href);
  };

  if (vessel) {
    vessel.classList.add("is-transitioning", `is-${kind}`);
    window.setTimeout(() => {
      vessel.classList.remove("is-transitioning", `is-${kind}`);
    }, ms + 40);
  }

  const canVT = typeof document !== "undefined" && "startViewTransition" in document && !reduced && kind !== "fast";
  if (canVT) {
    const doc = document as Document & {
      startViewTransition: (cb: () => void) => { finished: Promise<void> };
    };
    doc.startViewTransition(() => {
      run();
    });
    return;
  }
  run();
}
