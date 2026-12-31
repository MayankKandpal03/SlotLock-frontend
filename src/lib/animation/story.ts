import gsap from 'gsap'

export function story(root: HTMLElement) {
  const controller = new AbortController()
  const { signal } = controller
  const context = gsap.context(() => {
    gsap.from('.headline h1', { y: 12, duration: 0.52, ease: 'power3.out' })
    gsap.from('.ball', { yPercent: -170, rotate: -110, duration: 0.65, ease: 'bounce.out' })
  }, root)

  // Search is immediately usable. Pay for scroll animation only when it is needed.
  async function onScroll() {
    const { ScrollTrigger } = await import('gsap/ScrollTrigger')
    if (signal.aborted) return
    gsap.registerPlugin(ScrollTrigger)
    context.add(() => {
      const media = gsap.matchMedia()
      media.add('(min-width: 960px) and (pointer: fine)', () => {
        gsap.to('.hero-photo', {
          yPercent: 4,
          ease: 'none',
          scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true },
        })
      })
      const timeline = gsap.timeline({
        scrollTrigger: {
          trigger: '.court-demo',
          start: 'top 98%',
          end: 'center 72%',
          scrub: 0.3,
          once: true,
        },
      })
      timeline
        .from('.lines', { strokeDashoffset: 1, duration: 0.65, ease: 'power2.out' })
        .from('.net', { opacity: 0, duration: 0.3 }, '-=.25')
      return () => media.revert()
    })
  }
  const start = () =>
    void onScroll().catch((error) => console.warn('Court animation unavailable', error))
  if (window.scrollY || location.hash) start()
  else window.addEventListener('scroll', start, { once: true, passive: true, signal })
  return () => {
    controller.abort()
    context.revert()
  }
}
