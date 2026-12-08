import React from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { python } from '@codemirror/lang-python';

interface CodeEditorProps {
  value: string;
  onChange?: (val: string) => void;
  readOnly?: boolean;
  height?: string;
  placeholder?: string;
  ariaLabel?: string;
}

export const CodeEditor: React.FC<CodeEditorProps> = ({
  value,
  onChange,
  readOnly = false,
  height = '280px',
  placeholder,
  ariaLabel,
}) => {
  return (
    <div
      className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xs focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-100"
      aria-label={ariaLabel}
    >
      <CodeMirror
        value={value}
        height={height}
        extensions={[python()]}
        editable={!readOnly}
        readOnly={readOnly}
        placeholder={placeholder}
        onChange={(val) => onChange?.(val)}
        basicSetup={{
          lineNumbers: true,
          highlightActiveLineGutter: !readOnly,
          highlightActiveLine: !readOnly,
          foldGutter: true,
          autocompletion: !readOnly,
        }}
        className="text-[13px] leading-relaxed"
      />
    </div>
  );
};
