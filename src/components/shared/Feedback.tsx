import { type ComponentProps, type ReactNode, useId, useRef } from 'react'
import { AlertCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert'
import { Skeleton } from '@/components/ui/skeleton'
import { Empty, EmptyTitle, EmptyDescription } from '@/components/ui/empty'
import { Field, FieldLabel, FieldError } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Dialog, DialogTitle, DialogDescription, DialogContent } from '@/components/ui/dialog'
import { useWait } from '@/hooks/useClock'
import { Problem } from '@/lib/api/client'
export function ErrorState({ error, retry }: { error: Error | null; retry?: () => void }) {
  const wait = useWait(error)
  if (!error) return null
  const text =
    error instanceof Problem
      ? error.processing
        ? 'This request is still processing. Retry the same request in a moment.'
        : error.message
      : 'Something went wrong. Please try again.'
  return (
    <Alert variant="destructive">
      <AlertCircle />
      <AlertTitle>{text}</AlertTitle>
      {wait > 0 && <AlertDescription role="timer">Retry in {wait}s</AlertDescription>}
      {retry && (
        <Button variant="outline" disabled={!!wait} onClick={retry}>
          Try again
        </Button>
      )}
    </Alert>
  )
}
export function Loading() {
  return (
    <div className="stack" role="status">
      <span className="sr-only">Loading</span>
      <Skeleton className="h-12 w-2/3" />
      <Skeleton className="h-32 w-full" />
    </div>
  )
}
export function Blank({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <Empty>
      <EmptyTitle>{title}</EmptyTitle>
      {children && <EmptyDescription>{children}</EmptyDescription>}
    </Empty>
  )
}
export function TextField({
  label,
  error,
  children,
  ...props
}: ComponentProps<'input'> & { label: string; error?: string }) {
  const id = useId()
  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="relative">
        <Input
          {...props}
          id={id}
          aria-invalid={!!error}
          aria-describedby={error ? id + 'err' : undefined}
        />
        {children}
      </div>
      {error && <FieldError id={id + 'err'}>{error}</FieldError>}
    </Field>
  )
}
export function Sheet({
  title,
  description,
  close,
  focusAfterClose,
  children,
}: {
  title: string
  description: string
  close: () => void
  focusAfterClose?: () => HTMLElement | null
  children: ReactNode
}) {
  const opener = useRef(document.activeElement)
  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) close()
      }}
    >
      <DialogContent
        onCloseAutoFocus={(event) => {
          const destination = focusAfterClose?.()
          if (destination) {
            event.preventDefault()
            destination.focus({ preventScroll: true })
            destination.scrollIntoView({ block: 'start', behavior: 'instant' })
          } else if (opener.current instanceof HTMLElement && opener.current.isConnected) {
            event.preventDefault()
            opener.current.focus({ preventScroll: true })
          }
        }}
      >
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
        <div className="stack sheet-content">{children}</div>
      </DialogContent>
    </Dialog>
  )
}
