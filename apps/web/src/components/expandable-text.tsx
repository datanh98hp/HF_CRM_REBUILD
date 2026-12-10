'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';

type ExpandableTextProps = {
  id: string;
  text: string;
  className?: string;
};

export function ExpandableText({ id, text, className }: ExpandableTextProps) {
  const textRef = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [canExpand, setCanExpand] = useState(false);

  useEffect(() => {
    setExpanded(false);
  }, [text]);

  useEffect(() => {
    const element = textRef.current;
    if (!element) return;

    const updateOverflow = () => {
      if (!expanded) setCanExpand(element.scrollHeight > element.clientHeight + 1);
    };
    updateOverflow();
    const observer = new ResizeObserver(updateOverflow);
    observer.observe(element);
    return () => observer.disconnect();
  }, [expanded, text]);

  return (
    <div className="min-w-0">
      <p
        ref={textRef}
        id={id}
        className={`break-words text-pretty whitespace-pre-wrap ${className ?? ''} ${expanded ? '' : 'line-clamp-2'}`}
      >
        {text}
      </p>
      {canExpand && (
        <Button
          type="button"
          variant="link"
          size="xs"
          className="mt-1 h-auto p-0"
          aria-controls={id}
          aria-expanded={expanded}
          onClick={() => setExpanded((current) => !current)}
        >
          {expanded ? 'Thu gọn' : 'Mở rộng'}
        </Button>
      )}
    </div>
  );
}
