import React, { useState } from 'react';
import { cn } from '@/lib/utils';

interface VirtualKeyboardProps {
  text: string;
  onKeyPress: (key: string) => void;
}

const KEYBOARD_LAYOUT = [
  ['`', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '=', 'DEL'],
  ['TAB', 'Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P', '[', ']', '\\'],
  ['CAPS', 'A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', ';', "'", 'ENTER'],
  ['SHIFT', 'Z', 'X', 'C', 'V', 'B', 'N', 'M', ',', '.', '/', 'SHIFT'],
  ['SPACE']
];

export function VirtualKeyboard({ text, onKeyPress }: VirtualKeyboardProps) {
  const [activeKey, setActiveKey] = useState<string | null>(null);

  const handleKeyClick = (key: string) => {
    setActiveKey(key);
    onKeyPress(key);
    setTimeout(() => setActiveKey(null), 150);
  };

  return (
    <div className="flex flex-col gap-2 p-6 bg-[#11151C] rounded-xl border border-[#1F2937] shadow-2xl pointer-events-auto w-full">
      {/* Header */}
      <div className="flex items-center gap-2 mb-2">
        <div className="w-4 h-4 rounded bg-[#00FF9D]/20 flex items-center justify-center">
          <div className="w-2 h-2 bg-[#00FF9D] rounded-sm" />
        </div>
        <span className="text-[#00FF9D] font-mono text-sm font-bold tracking-wider">VIRTUAL KEYBOARD</span>
        <div className="ml-auto px-2 py-1 bg-[#1F2937] rounded text-xs text-gray-400 font-mono">HOVER + HOLD</div>
      </div>
      
      {/* Text Output Area */}
      <div className="w-full h-14 bg-[#0B0E14] border border-[#1F2937] rounded-lg mb-4 flex items-center px-4 font-mono text-white overflow-hidden whitespace-nowrap shadow-inner">
        {text}
        <span className="w-2 h-6 bg-[#00FF9D] ml-1 animate-pulse" />
        {!text && <span className="text-gray-600 italic">Type something...</span>}
      </div>

      {/* Keys */}
      <div className="flex flex-col gap-2">
        {KEYBOARD_LAYOUT.map((row, rowIndex) => (
          <div key={rowIndex} className="flex justify-center gap-2 w-full">
            {row.map((key, keyIndex) => {
              const isSpace = key === 'SPACE';
              const isSpecial = ['DEL', 'TAB', 'CAPS', 'ENTER', 'SHIFT'].includes(key);
              
              return (
                <button
                  key={`${key}-${keyIndex}`}
                  onClick={() => handleKeyClick(key)}
                  className={cn(
                    "relative flex items-center justify-center rounded-lg font-mono text-sm transition-all duration-75",
                    "bg-[#1A222D] text-gray-300 border border-[#2A3441] hover:bg-[#2A3441] hover:text-white hover:border-[#00FF9D]/50 active:scale-95",
                    isSpace ? "flex-1 h-12 max-w-2xl" : isSpecial ? "w-20 h-12 text-xs bg-[#151A22]" : "w-12 h-12",
                    activeKey === key && "bg-[#00FF9D] border-[#00FF9D] text-black shadow-[0_0_15px_rgba(0,255,157,0.5)]"
                  )}
                >
                  {key}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
