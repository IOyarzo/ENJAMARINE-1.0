import { useEffect, useRef, type PointerEvent } from "react";

export function SignaturePad({ onChange }: { onChange: (value: string) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = "#08263d";
    context.lineWidth = 2;
    context.lineCap = "round";
  }, []);

  function point(event: PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!;
    const box = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - box.left) / box.width) * canvas.width,
      y: ((event.clientY - box.top) / box.height) * canvas.height,
    };
  }

  return (
    <div className="grid gap-2">
      <canvas
        ref={canvasRef}
        width={520}
        height={160}
        className="w-full touch-none rounded-2xl border border-[#d7e3ea] bg-white"
        onPointerDown={(event) => {
          drawing.current = true;
          const context = canvasRef.current?.getContext("2d");
          const current = point(event);
          context?.beginPath();
          context?.moveTo(current.x, current.y);
        }}
        onPointerMove={(event) => {
          if (!drawing.current) return;
          const context = canvasRef.current?.getContext("2d");
          const current = point(event);
          context?.lineTo(current.x, current.y);
          context?.stroke();
        }}
        onPointerUp={() => {
          drawing.current = false;
          const canvas = canvasRef.current;
          if (canvas) onChange(canvas.toDataURL("image/png"));
        }}
      />
      <button
        type="button"
        className="justify-self-start text-sm font-semibold text-sea"
        onClick={() => {
          const canvas = canvasRef.current;
          const context = canvas?.getContext("2d");
          if (!canvas || !context) return;
          context.fillStyle = "#ffffff";
          context.fillRect(0, 0, canvas.width, canvas.height);
          onChange("");
        }}
      >
        Limpiar firma
      </button>
    </div>
  );
}
