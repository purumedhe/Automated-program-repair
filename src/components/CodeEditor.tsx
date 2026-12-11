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
      className="overflow-hidden rounded-lg border border-[#e5e2dc] bg-white focus-within:border-[#1e40af] focus-within:ring-2 focus-within:ring-blue-100"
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
