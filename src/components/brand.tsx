import Image from "next/image";
import { MonitorSmartphoneIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import medecIsotipo from "@/assets/medec-isotipo.webp";

/**
 * The app's lockup: the MED-EC shield (whose system it is), a divider, then the device icon and "techdex"
 * (that it is the inventory). size "sm" fits the header, "lg" the login card.
 */
export function Brand({ size = "sm", className }: { size?: "sm" | "lg"; className?: string }) {
  const lg = size === "lg";
  return (
    <span className={cn("inline-flex items-center font-semibold", lg ? "gap-3 text-xl" : "gap-2.5", className)}>
      <Image src={medecIsotipo} alt="MED-EC" priority className={cn("w-auto", lg ? "h-10" : "h-7")} />
      <span aria-hidden className={cn("w-px self-stretch bg-border", lg ? "my-1" : "my-0.5")} />
      <span className="inline-flex items-center gap-1.5">
        <MonitorSmartphoneIcon className={lg ? "size-6" : "size-5"} />
        techdex
      </span>
    </span>
  );
}
