import React from 'react';
import { Message } from '../types';
import { ReplyText } from './ReplyText';

interface ChatAreaProps {
  connected: boolean;
  messages: Message[];
  messagesEndRef: React.RefObject<HTMLDivElement>;
  isThinking: boolean;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
}

export const ChatArea: React.FC<ChatAreaProps> = ({
  connected,
  messages,
  messagesEndRef,
  isThinking,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
}) => {
  return (
    <div className="chat-area">
      <div className="messages-container">
        {hasMore && (
          <div className="chat-load-more">
            <button
              className="chat-load-more__btn"
              onClick={onLoadMore}
              disabled={loadingMore}
            >
              {loadingMore ? 'Loading...' : 'Load older messages'}
            </button>
          </div>
        )}
        {messages.length === 0 && (
          <div className="message message--system">
            {connected ? 'Say hello or open Settings to choose your model.' : 'Connecting to the local backend...'}
          </div>
        )}
        {messages.map((msg) => (
          <div key={msg.id} className={'message message--' + msg.role}>
            {msg.role === 'salieri' ? <ReplyText text={msg.content} /> : msg.content}
          </div>
        ))}
        {isThinking && (
          <div className="message message--salieri">
            <div className="loading-dots">
              <span /><span /><span />
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>
    </div>
  );
};
