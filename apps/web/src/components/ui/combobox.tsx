"use client"

import * as React from "react"
import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox"
import { Check, ChevronDown, Search } from "lucide-react"
import { cn } from "cn"

export type ComboboxOption = {
  value: string
  label: string
}

type ComboboxProps = {
  options: ComboboxOption[]
  value: string
  onValueChange: (value: string) => void
  id?: string
  ariaLabel: string
  placeholder: string
  searchPlaceholder: string
  emptyMessage: string
  disabled?: boolean
  className?: string
}

function Combobox({
  options,
  value,
  onValueChange,
  id,
  ariaLabel,
  placeholder,
  searchPlaceholder,
  emptyMessage,
  disabled = false,
  className,
}: ComboboxProps) {
  const items = React.useMemo(
    () => [{ value: "", label: placeholder }, ...options],
    [options, placeholder],
  )
  const selectedValue = items.find((item) => item.value === value) ?? items[0]

  return (
    <div className={cn("min-w-0", className)}>
      <ComboboxPrimitive.Root
        items={items}
        value={selectedValue}
        onValueChange={(option: ComboboxOption | null) => onValueChange(option?.value ?? "")}
        itemToStringLabel={(option: ComboboxOption) => option.label}
        isItemEqualToValue={(option: ComboboxOption, selected: ComboboxOption) => option.value === selected.value}
        autoHighlight
        disabled={disabled}
      >
        <ComboboxPrimitive.InputGroup
          data-disabled={disabled || undefined}
          className="relative flex h-11 w-full items-center rounded-xl border border-border-strong bg-surface transition-colors focus-within:border-focus focus-within:ring-2 focus-within:ring-focus data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50 md:h-10"
        >
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 size-4 text-muted-foreground" />
          <ComboboxPrimitive.Input
            id={id}
            aria-label={ariaLabel}
            className="h-full min-w-0 flex-1 rounded-xl bg-transparent py-1 pr-1 pl-10 text-base text-foreground outline-none placeholder:text-muted-foreground md:text-sm"
            placeholder={searchPlaceholder}
          />
          <ComboboxPrimitive.Trigger
            aria-label={`Mở ${ariaLabel.toLocaleLowerCase("vi-VN")}`}
            className="mr-1 inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none"
          >
            <ChevronDown aria-hidden="true" className="size-4" />
          </ComboboxPrimitive.Trigger>
        </ComboboxPrimitive.InputGroup>
        <ComboboxPrimitive.Portal>
          <ComboboxPrimitive.Positioner align="start" className="z-50 outline-none" sideOffset={4}>
            <ComboboxPrimitive.Popup className="w-[var(--anchor-width)] max-w-[var(--available-width)] rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10">
              <ComboboxPrimitive.Empty className="px-3 py-4 text-center text-sm text-muted-foreground">
                {emptyMessage}
              </ComboboxPrimitive.Empty>
              <ComboboxPrimitive.List className="max-h-[min(20rem,var(--available-height))] overflow-y-auto overscroll-contain">
                {(option: ComboboxOption, index: number) => (
                  <ComboboxPrimitive.Item
                    className="flex min-h-10 cursor-default items-center gap-2 rounded-lg px-3 py-2 text-sm outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                    index={index}
                    key={option.value || "all"}
                    value={option}
                  >
                    <ComboboxPrimitive.ItemIndicator className="flex size-4 shrink-0 items-center justify-center">
                      <Check aria-hidden="true" className="size-4" />
                    </ComboboxPrimitive.ItemIndicator>
                    <span className="min-w-0 break-words">{option.label}</span>
                  </ComboboxPrimitive.Item>
                )}
              </ComboboxPrimitive.List>
            </ComboboxPrimitive.Popup>
          </ComboboxPrimitive.Positioner>
        </ComboboxPrimitive.Portal>
      </ComboboxPrimitive.Root>
    </div>
  )
}

export { Combobox }
