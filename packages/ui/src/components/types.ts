import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ControlSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ControlSize;
  /** Shows a spinner and disables the button while pending. */
  loading?: boolean;
  children: ReactNode;
}

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Required accessible name — the button renders no visible text. */
  label: string;
  variant?: ButtonVariant;
  size?: ControlSize;
  children: ReactNode;
}

export type BadgeTone = 'neutral' | 'accent' | 'accent2' | 'success' | 'warn' | 'danger' | 'info';

export interface BadgeProps {
  tone?: BadgeTone;
  size?: 'sm' | 'md';
  children: ReactNode;
}

export interface ProgressBarProps {
  /** 0..1; `null` renders an indeterminate shimmer. */
  value: number | null;
  label?: string;
  /** Shows e.g. "42%" next to the label. */
  showPercent?: boolean;
  size?: 'sm' | 'md';
  /** Any CSS color; defaults to the amber accent. */
  color?: string;
  className?: string;
}

export interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}

export interface SliderProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  /** Formats the numeric readout, e.g. percent. */
  formatValue?: (value: number) => string;
  disabled?: boolean;
  /** Marks the input with `aria-invalid` styling without disabling it. */
  emphasized?: boolean;
}

export interface SegmentedOption {
  value: string;
  label: string;
}

export interface SegmentedControlProps {
  options: SegmentedOption[];
  value: string;
  onChange: (value: string) => void;
  /** Accessible name for the group. */
  ariaLabel: string;
  size?: ControlSize;
  disabled?: boolean;
}

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  footer?: ReactNode;
  /** Width class: sm 420px, md 560px, lg 720px. */
  size?: 'sm' | 'md' | 'lg';
}

export interface SpinnerProps {
  size?: ControlSize | 'xs';
  label?: string;
}
