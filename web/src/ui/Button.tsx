import type { ButtonHTMLAttributes, ReactNode } from "react";

export type ButtonVariant =
  | "brand"
  | "hunter"
  | "runner"
  | "hazard"
  | "surface"
  | "ghost";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: "md" | "lg" | "action";
  fullWidth?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  brand:
    "bg-brand text-brand-ink hover:brightness-95 active:scale-[0.98] disabled:opacity-40",
  hunter:
    "bg-hunter text-hunter-ink hover:brightness-95 active:scale-[0.98] disabled:opacity-40",
  runner:
    "bg-runner text-runner-ink hover:brightness-95 active:scale-[0.98] disabled:opacity-40",
  hazard:
    "bg-hazard text-hazard-ink hover:brightness-95 active:scale-[0.98] disabled:opacity-40",
  surface:
    "bg-surface-2 text-text-hi border border-line hover:bg-surface-3 active:scale-[0.98] disabled:opacity-40",
  ghost:
    "bg-transparent text-text-mid hover:text-text-hi hover:bg-surface-2 active:scale-[0.98] disabled:opacity-40",
};

const SIZE_CLASSES = {
  md: "min-h-12 px-4 text-sm font-semibold rounded-[8px]",
  lg: "min-h-14 px-5 text-base font-bold rounded-[8px]",
  action: "min-h-16 px-6 text-lg font-extrabold rounded-[12px]",
};

export function Button({
  variant = "surface",
  size = "md",
  fullWidth = false,
  className = "",
  type = "button",
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 transition-transform duration-120 cursor-pointer disabled:cursor-not-allowed select-none ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${fullWidth ? "w-full" : ""} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
