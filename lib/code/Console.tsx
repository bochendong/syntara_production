import type { ComponentPropsWithoutRef } from 'react';

// Children are either literal output or structured test results. No Markdown parsing.
export function Console({
  error = false,
  ...props
}: ComponentPropsWithoutRef<'pre'> & { error?: boolean }) {
  return <pre data-code="console" data-error={error} {...props} />;
}
