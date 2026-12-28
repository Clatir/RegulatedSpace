/** A bar of buttons at the bottom of a page: the messages in the corner are lifted above it, however tall it is. */
import { useEffect, useRef } from 'react'

export function useToastLift<E extends HTMLElement>() {
  const bar = useRef<E>(null)
  useEffect(() => {
    const root = document.documentElement.style
    const watch = new ResizeObserver(() => root.setProperty('--toast-lift', `${bar.current?.offsetHeight ?? 0}px`))
    watch.observe(bar.current!)
    return () => {
      watch.disconnect()
      root.removeProperty('--toast-lift')
    }
  }, [])
  return bar
}
