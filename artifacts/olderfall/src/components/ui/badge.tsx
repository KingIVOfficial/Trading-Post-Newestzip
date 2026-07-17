import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "inline-flex items-center rounded-sm border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 uppercase tracking-wider",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-primary/20 text-primary hover:bg-primary/30",
        secondary:
          "border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/80",
        destructive:
          "border-transparent bg-destructive/20 text-destructive hover:bg-destructive/30",
        outline: "text-foreground",
        // ── Polygon Fallens ──────────────────────────────────────────────
        elf_fallen:  "border-violet-500/50 bg-violet-500/10 text-violet-300",
        vamp_fallen: "border-rose-500/50  bg-rose-500/10  text-rose-300",
        // ── Moonbeam ─────────────────────────────────────────────────────
        moonbeam_fallen: "border-indigo-500/50 bg-indigo-500/10 text-indigo-300",
        n3mus_fallen:    "border-cyan-500/50   bg-cyan-500/10   text-cyan-300",
        booster:         "border-green-500/50  bg-green-500/10  text-green-300",
        // ── Arbitrum Nova ────────────────────────────────────────────────
        nova_fallen: "border-orange-500/50 bg-orange-500/10 text-orange-300",
        // ── SKALE ────────────────────────────────────────────────────────
        olderfall_fallen:"border-teal-500/50  bg-teal-500/10  text-teal-300",
        // ── Top-level fallen (generic fallback when subCategory is absent) ─
        fallen:          "border-teal-500/50  bg-teal-500/10  text-teal-300",
        // ── Polygon gear ─────────────────────────────────────────────────
        armor:       "border-blue-500/50  bg-blue-500/10  text-blue-300",
        weapon:      "border-red-500/50   bg-red-500/10   text-red-300",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant, className }))} {...props} />
  )
}

export { Badge, badgeVariants }