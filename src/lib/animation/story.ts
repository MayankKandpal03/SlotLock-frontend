import gsap from 'gsap'

export function story(root: HTMLElement, step: (n: number) => void) {
  const controller = new AbortController()
  const context = gsap.context(() => {
    gsap.fromTo(
      '.hero h1',
      { opacity: 0.75, y: 14 },
      { opacity: 1, y: 0, duration: 0.72, ease: 'power3.out' },
    )
    gsap.from('.court-lines path', { strokeDashoffset: 1, duration: 1, delay: 0.15 })
    gsap.to('.court-lines', { opacity: 0, duration: 0.32, delay: 1.15 })
  }, root)

  // Avoid loading the scrolling engine for visitors who use only the search form.
  const { signal } = controller
  const onScroll = async () => {
    const { ScrollTrigger } = await import('gsap/ScrollTrigger')
    if (signal.aborted) return
    gsap.registerPlugin(ScrollTrigger)
    context.add(() => {
      gsap.to('.hero-photo', {
        yPercent: -4.7,
        ease: 'none',
        scrollTrigger: { trigger: '.hero', scrub: true, start: 'top top', end: 'bottom top' },
      })
      gsap.from('.preview', {
        y: 24,
        opacity: 0.5,
        duration: 0.65,
        scrollTrigger: { trigger: '.preview', start: 'top 90%' },
      })
      const timeline = gsap.timeline({
        scrollTrigger: { trigger: '#how', start: 'top 55%', once: true },
      })
      timeline
        .from('.demo path', { strokeDashoffset: 1, duration: 0.65 })
        .call(() => step(1), [], 1.2)
        .call(() => step(2), [], 3.1)
      root.querySelectorAll('.steps button').forEach((el) =>
        el.addEventListener('click', () => timeline.kill(), {
          once: true,
          signal: controller.signal,
        }),
      )
    })
  }
  if (window.scrollY || location.hash) void onScroll()
  else window.addEventListener('scroll', onScroll, { once: true, passive: true, signal })
  return () => {
    controller.abort()
    context.revert()
  }
}
