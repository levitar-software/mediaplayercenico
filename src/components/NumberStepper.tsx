import type { KeyboardEventHandler, Ref } from 'react'
import './NumberStepper.css'

interface NumberStepperProps {
  value: string
  onChange: (value: string) => void
  min: number
  max?: number
  inputRef?: Ref<HTMLInputElement>
  inputClassName?: string
  onKeyDown?: KeyboardEventHandler<HTMLInputElement>
  ariaLabel: string
}

export function NumberStepper({ value, onChange, min, max, inputRef, inputClassName = '', onKeyDown, ariaLabel }: NumberStepperProps) {
  function adjust(delta: number) {
    const parsed = Number.parseInt(value, 10)
    const baseValue = Number.isInteger(parsed) ? parsed : min
    const nextValue = Math.max(min, max === undefined ? baseValue + delta : Math.min(max, baseValue + delta))
    onChange(String(nextValue))
  }

  return (
    <span className="number-stepper">
      <button className="number-stepper-button" type="button" onClick={() => adjust(-1)} aria-label={`Diminuir ${ariaLabel}`}>
        −
      </button>
      <input
        ref={inputRef}
        className={inputClassName}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/[^0-9]/g, ''))}
        onKeyDown={onKeyDown}
        aria-label={ariaLabel}
      />
      <button className="number-stepper-button" type="button" onClick={() => adjust(1)} aria-label={`Aumentar ${ariaLabel}`}>
        +
      </button>
    </span>
  )
}
