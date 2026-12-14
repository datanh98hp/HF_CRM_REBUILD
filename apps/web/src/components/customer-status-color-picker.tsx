'use client';

import { useEffect, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { Popover } from '@base-ui/react/popover';
import { HexColorPicker } from 'react-colorful';
import { Input } from '@/components/ui/input';
import { customerStatusColorHex } from '@/lib/customer-status-styles';

type CustomerStatusColorPickerProps = {
  id: string;
  value: string;
  savedColors: string[];
  onChange: (color: string) => void;
};

function normalizeHexColor(value: string) {
  const trimmed = value.trim();
  const normalized = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
  return /^#[\da-f]{6}$/i.test(normalized) ? normalized.toUpperCase() : null;
}

export function CustomerStatusColorPicker({
  id,
  value,
  savedColors,
  onChange,
}: CustomerStatusColorPickerProps) {
  const colorHex = customerStatusColorHex(value);
  const [hexInput, setHexInput] = useState(colorHex);

  useEffect(() => {
    setHexInput(colorHex);
  }, [colorHex]);

  function updateColor(nextValue: string) {
    const nextColor = normalizeHexColor(nextValue);
    if (!nextColor) return;
    setHexInput(nextColor);
    onChange(nextColor);
  }

  return (
    <Popover.Root>
      <Popover.Trigger
        id={id}
        type="button"
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-value`}
        className="flex h-11 w-full items-center gap-3 rounded-lg border border-input bg-background px-3 text-left text-sm outline-none transition-colors hover:bg-muted/40 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-10"
      >
        <span
          aria-hidden="true"
          className="size-6 shrink-0 rounded-md border border-black/10"
          style={{ backgroundColor: colorHex }}
        />
        <span id={`${id}-value`} className="flex-1 font-mono">{colorHex}</span>
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={8} className="z-50">
          <Popover.Popup className="w-80 max-w-[calc(100vw-2rem)] space-y-4 rounded-xl border border-border bg-popover p-4 text-popover-foreground shadow-lg outline-none">
            <div className="space-y-1">
              <Popover.Title className="text-sm font-semibold">Chọn màu nhãn</Popover.Title>
              <Popover.Description className="text-xs text-muted-foreground">
                Chọn vùng màu, chỉnh mã HEX hoặc dùng màu đã lưu.
              </Popover.Description>
            </div>
            <HexColorPicker
              color={colorHex}
              onChange={updateColor}
              style={{ width: '100%', height: 176 }}
            />
            <div className="flex items-end gap-3">
              <span
                aria-hidden="true"
                className="mb-0.5 size-9 shrink-0 rounded-lg border border-black/10"
                style={{ backgroundColor: colorHex }}
              />
              <div className="min-w-0 flex-1 space-y-1">
                <label htmlFor={`${id}-hex`} className="text-xs font-medium text-muted-foreground">
                  HEX
                </label>
                <Input
                  id={`${id}-hex`}
                  aria-label="Mã màu HEX"
                  value={hexInput}
                  onChange={(event) => {
                    const nextValue = event.target.value;
                    setHexInput(nextValue);
                    const nextColor = normalizeHexColor(nextValue);
                    if (nextColor) onChange(nextColor);
                  }}
                  onBlur={() => {
                    const nextColor = normalizeHexColor(hexInput);
                    if (nextColor) updateColor(nextColor);
                    else setHexInput(colorHex);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') event.currentTarget.blur();
                  }}
                  className="h-9 bg-background font-mono text-sm uppercase"
                  autoComplete="off"
                  maxLength={7}
                  spellCheck={false}
                />
              </div>
            </div>
            {savedColors.length > 0 && (
              <div className="space-y-2 border-t border-border pt-3">
                <p className="text-xs font-medium text-muted-foreground">Màu đã lưu</p>
                <div className="flex flex-wrap gap-2">
                  {savedColors.map((savedColor) => {
                    const swatch = customerStatusColorHex(savedColor);
                    const isSelected = swatch === colorHex;
                    return (
                      <button
                        key={swatch}
                        type="button"
                        aria-label={`Chọn màu ${swatch}`}
                        aria-pressed={isSelected}
                        title={swatch}
                        onClick={() => updateColor(swatch)}
                        className={`grid size-8 shrink-0 place-items-center rounded-lg border border-black/10 outline-none transition-transform hover:scale-105 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${isSelected ? 'ring-2 ring-ring ring-offset-2' : ''}`}
                        style={{ backgroundColor: swatch }}
                      >
                        {isSelected && <Check aria-hidden="true" className="size-4 text-white drop-shadow" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
