"use client";
import { useEffect, useRef } from "react";
import JsBarcode from "jsbarcode";

export function Barcode({ value, height = 40, fontSize = 12 }: { value: string; height?: number; fontSize?: number }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (ref.current && value) {
      try {
        JsBarcode(ref.current, value, {
          format: value.length === 13 && /^\d+$/.test(value) ? "EAN13" : "CODE128",
          height, fontSize, margin: 2, displayValue: true,
        });
      } catch { /* invalid barcode value */ }
    }
  }, [value, height, fontSize]);
  return <svg ref={ref} />;
}

