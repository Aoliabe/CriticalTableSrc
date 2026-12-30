// DropZone.tsx — a place to drop a file on, or click to choose one.
import { useRef, useState, type HTMLAttributes, type ReactNode, type Ref } from "react";
import { droppedFiles } from "../../shared/dropped";
import { withType } from "../../shared/filetype";

type Props = Omit<HTMLAttributes<HTMLDivElement>, "onDrop" | "onClick" | "onKeyDown"> & {
  accept: string;
  disabled?: boolean;
  children: ReactNode;
} & ({ onFile: (f: File) => void; onFiles?: undefined } | { /** several at once */ onFiles: (f: File[]) => void; onFile?: undefined });

export function DropZone({ accept, onFile, onFiles, disabled, className = "", children, ...div }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const take = (files: File[]) => { if (!files[0] || disabled) return; if (onFiles) onFiles(files); else onFile(files[0]); };
  const choose = () => { if (!disabled) input.current!.click(); };
  return (
    <>
      <div {...div} className={`${className}${over ? " dragover" : ""}`}
           tabIndex={0} role="button" onClick={choose}
           onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose(); } }}
           onDragOver={e => { e.preventDefault(); setOver(true); }}
           onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }}
           onDrop={e => {
             e.preventDefault();
             e.stopPropagation();
             setOver(false);
             void droppedFiles(e.dataTransfer, accept.includes("image/")).then(take);
           }}>
        {children}
      </div>
      <input ref={input} type="file" accept={accept} multiple={!!onFiles} hidden onChange={e => {
        const files = [...e.target.files ?? []];
        e.target.value = "";
        void Promise.all(files.map(withType)).then(take);
      }} />
    </>
  );
}

type InputProps = { ref: Ref<HTMLInputElement>; accept: string; onFile: (f: File) => void; className?: string };

/** Hidden: something else opens it. The same file can be chosen again. */
export function FileInput({ ref, accept, onFile, className }: InputProps) {
  return <input ref={ref} type="file" accept={accept} className={className} hidden onChange={e => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f) void withType(f).then(onFile);
  }} />;
}
