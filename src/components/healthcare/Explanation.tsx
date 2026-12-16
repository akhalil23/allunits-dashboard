import { useState, type ReactNode } from 'react';
import { Info } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

/** One accessible explanation control for mouse, keyboard and touch. */
export function Explanation({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="icon" aria-label={`About ${label}`} title={`About ${label}`}
          className="h-7 w-7 shrink-0 text-muted-foreground hover:text-foreground"
          onMouseEnter={() => setOpen(true)} onClick={(event) => { event.preventDefault(); setOpen(true); }}>
          <Info aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent onOpenAutoFocus={(event) => event.preventDefault()} align="start" className="z-[100] w-80 max-w-[calc(100vw-2rem)] text-xs leading-relaxed" onMouseLeave={() => setOpen(false)}>
        <div className="font-semibold mb-1">{label}</div>
        <div>{children}</div>
      </PopoverContent>
    </Popover>
  );
}
