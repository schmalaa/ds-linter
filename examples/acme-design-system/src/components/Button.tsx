export interface ButtonProps {
  /** Visible button label text. */
  label: string;
  /** Visual emphasis variant. */
  variant?: 'primary' | 'secondary' | 'danger';
  /** Button size scale. */
  scale?: 'sm' | 'md' | 'lg';
  /** Disables user interaction when true. */
  disabled?: boolean;
  /** Click callback invoked when the button is pressed. */
  onClick?: () => void;
}

/**
 * React button primitive aligned with Acme design tokens and semantic variants.
 */
export function Button({
  label,
  variant = 'primary',
  scale = 'md',
  disabled = false,
  onClick,
}: ButtonProps) {
  return (
    <button
      type="button"
      data-variant={variant}
      data-scale={scale}
      disabled={disabled}
      onClick={onClick}
    >
      {label}
    </button>
  );
}
