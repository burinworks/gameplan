import { useRef } from 'react';

export function CountValue({ value }: { value: number }) {
  const prev = useRef(value);
  const changes = useRef(0);
  if (prev.current !== value) {
    prev.current = value;
    changes.current += 1;
  }
  return (
    <span key={changes.current} className="num gp-countv" data-changed={changes.current > 0 ? '' : undefined}>
      {value}
    </span>
  );
}
