"use client";
import NextLink from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ComponentProps } from "react";
export function useFieldPath() {
  const path = usePathname();
  const [local, setLocal] = useState<string | null>(null);
  useEffect(() => {
    setLocal(null);
  }, [path]);
  useEffect(() => {
    const update = () => setLocal(window.location.pathname);
    window.addEventListener("field:navigate", update);
    window.addEventListener("popstate", update);
    return () => {
      window.removeEventListener("field:navigate", update);
      window.removeEventListener("popstate", update);
    };
  }, []);
  return local ?? path;
}
export default function FieldLink(props: ComponentProps<typeof NextLink>) {
  return (
    <NextLink
      {...props}
      onClick={(event) => {
        props.onClick?.(event);
        if (
          !event.defaultPrevented &&
          !navigator.onLine &&
          typeof props.href === "string" &&
          /^\/(hoy|finca|planes)(\/|\?|$)/.test(props.href)
        ) {
          event.preventDefault();
          window.history.pushState(null, "", props.href);
          window.dispatchEvent(new Event("field:navigate"));
        }
      }}
    />
  );
}
