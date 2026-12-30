import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { INFO_MODAL_CONTENT, type InfoModalTopic } from '../data/products';

interface InfoModalProps {
  topic: InfoModalTopic | null;
  onClose: () => void;
}

export function InfoModal({ topic, onClose }: InfoModalProps) {
  useEffect(() => {
    if (!topic) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [topic, onClose]);

  if (!topic) return null;
  const content = INFO_MODAL_CONTENT[topic];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0f1114]/65"
      role="dialog"
      aria-modal="true"
      aria-labelledby="info-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[540px] bg-[#fcfcfc] border border-[#eaeaea] rounded-2xl p-8 shadow-[0_24px_60px_rgba(15,17,20,0.2)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="info-modal-title"
              className="text-[24px] font-bold tracking-[-0.025em] text-[#17191b]"
            >
              {content.title}
            </h2>
            <p className="mt-1 text-[14px] text-[#5d5e69]">{content.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#17191b] hover:bg-[#f2f2f2] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-6 space-y-5 border-t border-[#eaeaea] pt-6">
          {content.sections.map((s) => (
            <div key={s.heading}>
              <h3 className="text-[14px] font-semibold text-[#17191b]">{s.heading}</h3>
              <p className="mt-1.5 text-[14px] leading-[1.65] text-[#5d5e69]">{s.body}</p>
            </div>
          ))}
        </div>

        <div className="mt-8 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-full bg-[#17191b] text-white text-[13px] font-semibold hover:bg-[#315cff] transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
