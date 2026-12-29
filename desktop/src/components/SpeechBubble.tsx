import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ReplyText } from './ReplyText';

interface SpeechBubbleProps {
  message: string | null;
  isThinking: boolean;
  isVisible: boolean;
  pending: boolean;
  onDismiss: () => void;
  onRead: () => void;
}

export const SpeechBubble: React.FC<SpeechBubbleProps> = ({
  message,
  isThinking,
  isVisible,
  pending,
  onDismiss,
  onRead,
}) => {
  const body = useRef<HTMLSpanElement>(null);
  const [clipped, setClipped] = useState(false);
  useLayoutEffect(() => {
    const element = body.current;
    setClipped(!!element && element.scrollHeight > element.clientHeight + 1);
  }, [message, isVisible, isThinking]);
  const [hover, setHover] = useState(false);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!isVisible) {
      setHover(false);
      setFocused(false);
      return;
    }
    if (pending || hover || focused) return;
    const timeout = window.setTimeout(onDismiss, clipped ? 20000 : 8000);
    return () => window.clearTimeout(timeout);
  }, [isVisible, message, pending, hover, focused, clipped, onDismiss]);

  if (!isVisible) return null;

  return (
    <button className="speech-bubble speech-bubble--visible" type="button"
      onPointerEnter={() => setHover(true)} onPointerLeave={() => setHover(false)}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      aria-description={clipped ? 'Read in chat' : 'Dismiss'} onClick={clipped ? onRead : onDismiss}>
      <span className="speech-bubble__text" ref={body}>
        {isThinking ? (
          <span className="speech-bubble__thinking" aria-label="Thinking">
            <span /><span /><span />
          </span>
        ) : (
          <ReplyText text={message ?? ''} />
        )}
      </span>
      {clipped && <span className="speech-bubble__read">Read in chat →</span>}
      <span className="speech-bubble__tail" />
    </button>
  );
};
