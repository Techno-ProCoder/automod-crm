import React, { useState, useEffect, useRef } from 'react';
import { FiSend, FiSearch, FiUser, FiClock } from 'react-icons/fi';
import axios from 'axios';
import CrmSkeleton from "../../components/shared/CrmSkeleton";

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const Messages = () => {
  const [conversations, setConversations] = useState([]);
  const [selectedConversation, setSelectedConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchConversations();
  }, []);

  useEffect(() => {
    if (selectedConversation) {
      fetchMessages(selectedConversation.id);
    }
  }, [selectedConversation]);

  const fetchConversations = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_URL}/messages/conversations`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setConversations(response.data || []);
      setLoading(false);
    } catch (error) {
      console.error('Error fetching conversations:', error);
      setLoading(false);
    }
  };

  const fetchMessages = async (conversationId) => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_URL}/messages/${conversationId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setMessages(response.data || []);
    } catch (error) {
      console.error('Error fetching messages:', error);
    }
  };

  const selectedConversationRef = useRef(null);
  selectedConversationRef.current = selectedConversation;

  const fetchConversationsSilentRef = useRef(async () => {});
  fetchConversationsSilentRef.current = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      if (!token) return;
      const response = await axios.get(`${API_URL}/messages/conversations`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setConversations(response.data || []);
    } catch (error) {
      console.error('Error fetching conversations:', error);
    }
  };

  const fetchMessagesRef = useRef(fetchMessages);
  fetchMessagesRef.current = fetchMessages;

  useEffect(() => {
    const POLL_MS = 10000;
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchConversationsSilentRef.current();
      const c = selectedConversationRef.current;
      if (c?.id) fetchMessagesRef.current(c.id);
    }, POLL_MS);
    return () => clearInterval(id);
  }, []);

  const sendMessage = async (e) => {
    e.preventDefault();
    if (!newMessage.trim() || !selectedConversation) return;

    try {
      const token = localStorage.getItem('accessToken');
      await axios.post(`${API_URL}/messages`, {
        conversationId: selectedConversation.id,
        content: newMessage
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });

      setNewMessage('');
      fetchMessages(selectedConversation.id);
    } catch (error) {
      console.error('Error sending message:', error);
    }
  };

  const filteredConversations = conversations.filter(conv =>
    conv.name?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const formatTime = (timestamp) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diffInHours = (now - date) / (1000 * 60 * 60);

    if (diffInHours < 24) {
      return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    }
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };

  return (
    <div className="messages-container">
      {/* Conversations List */}
      <div className="conversations-panel">
        <div className="panel-header">
          <h2>Messages</h2>
          <div className="search-box">
            <FiSearch />
            <input
              type="text"
              placeholder="Search conversations..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="conversations-list">
          {loading ? (
            <CrmSkeleton name="shared-messages-conversations" loading layout="shared-messages-conversations">
              <div style={{ minHeight: 240, width: "100%" }} />
            </CrmSkeleton>
          ) : filteredConversations.length > 0 ? (
            filteredConversations.map((conv) => (
              <div
                key={conv.id}
                className={`conversation-item ${selectedConversation?.id === conv.id ? 'active' : ''}`}
                onClick={() => setSelectedConversation(conv)}
              >
                <div className="avatar">
                  {conv.name?.charAt(0) || '?'}
                </div>
                <div className="conversation-info">
                  <div className="conversation-header">
                    <h4>{conv.name}</h4>
                    <span className="time">{formatTime(conv.lastMessageTime)}</span>
                  </div>
                  <p className="last-message">{conv.lastMessage}</p>
                </div>
                {conv.unreadCount > 0 && (
                  <div className="unread-badge">{conv.unreadCount}</div>
                )}
              </div>
            ))
          ) : (
            <div className="empty-state">
              <FiUser size={48} />
              <p>No conversations found</p>
            </div>
          )}
        </div>
      </div>

      {/* Messages Panel */}
      <div className="messages-panel">
        {selectedConversation ? (
          <>
            <div className="chat-header">
              <div className="avatar">
                {selectedConversation.name?.charAt(0) || '?'}
              </div>
              <div>
                <h3>{selectedConversation.name}</h3>
                <p className="status">Active now</p>
              </div>
            </div>

            <div className="messages-list">
              {messages.map((msg, index) => (
                <div
                  key={index}
                  className={`message ${msg.isMine ? 'mine' : 'theirs'}`}
                >
                  {!msg.isMine && (
                    <div className="message-avatar">
                      {selectedConversation.name?.charAt(0) || '?'}
                    </div>
                  )}
                  <div className="message-content">
                    <p>{msg.content}</p>
                    <span className="message-time">
                      <FiClock size={12} />
                      {formatTime(msg.timestamp)}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <form className="message-input" onSubmit={sendMessage}>
              <input
                type="text"
                placeholder="Type a message..."
                value={newMessage}
                onChange={(e) => setNewMessage(e.target.value)}
              />
              <button type="submit" disabled={!newMessage.trim()}>
                <FiSend />
              </button>
            </form>
          </>
        ) : (
          <div className="empty-chat">
            <FiUser size={64} />
            <h3>Select a conversation</h3>
            <p>Choose a conversation from the list to start messaging</p>
          </div>
        )}
      </div>

      <style jsx>{`
        .messages-container {
          display: grid;
          grid-template-columns: 350px 1fr;
          height: calc(100vh - 100px);
          background: white;
          border-radius: 12px;
          overflow: hidden;
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
        }

        .conversations-panel {
          border-right: 1px solid #e5e7eb;
          display: flex;
          flex-direction: column;
        }

        .panel-header {
          padding: 1.5rem;
          border-bottom: 1px solid #e5e7eb;
        }

        .panel-header h2 {
          margin: 0 0 1rem 0;
          color: #1e293b;
          font-size: 1.5rem;
        }

        .search-box {
          position: relative;
          display: flex;
          align-items: center;
        }

        .search-box svg {
          position: absolute;
          left: 12px;
          color: #9ca3af;
        }

        .search-box input {
          width: 100%;
          padding: 0.75rem 0.75rem 0.75rem 2.5rem;
          border: 1px solid #e5e7eb;
          border-radius: 8px;
          font-size: 0.875rem;
        }

        .search-box input:focus {
          outline: none;
          border-color: #3b82f6;
        }

        .conversations-list {
          flex: 1;
          overflow-y: auto;
        }

        .conversation-item {
          display: flex;
          gap: 1rem;
          padding: 1rem 1.5rem;
          cursor: pointer;
          transition: background 0.2s;
          border-bottom: 1px solid #f3f4f6;
        }

        .conversation-item:hover {
          background: #f9fafb;
        }

        .conversation-item.active {
          background: #f0f9ff;
          border-left: 3px solid #3b82f6;
        }

        .avatar {
          width: 48px;
          height: 48px;
          border-radius: 50%;
          background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
          color: white;
          display: flex;
          align-items: center;
          justify-content: center;
          font-weight: 600;
          flex-shrink: 0;
        }

        .conversation-info {
          flex: 1;
          min-width: 0;
        }

        .conversation-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 0.25rem;
        }

        .conversation-header h4 {
          margin: 0;
          font-size: 0.95rem;
          color: #1e293b;
          font-weight: 600;
        }

        .time {
          font-size: 0.75rem;
          color: #9ca3af;
        }

        .last-message {
          margin: 0;
          font-size: 0.875rem;
          color: #64748b;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .unread-badge {
          width: 24px;
          height: 24px;
          border-radius: 50%;
          background: #3b82f6;
          color: white;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 0.75rem;
          font-weight: 600;
          flex-shrink: 0;
        }

        .messages-panel {
          display: flex;
          flex-direction: column;
        }

        .chat-header {
          padding: 1.5rem;
          border-bottom: 1px solid #e5e7eb;
          display: flex;
          align-items: center;
          gap: 1rem;
        }

        .chat-header h3 {
          margin: 0;
          color: #1e293b;
          font-size: 1.125rem;
        }

        .status {
          margin: 0.25rem 0 0 0;
          color: #10b981;
          font-size: 0.75rem;
        }

        .messages-list {
          flex: 1;
          overflow-y: auto;
          padding: 1.5rem;
          display: flex;
          flex-direction: column;
          gap: 1rem;
        }

        .message {
          display: flex;
          gap: 0.75rem;
          max-width: 70%;
        }

        .message.mine {
          margin-left: auto;
          flex-direction: row-reverse;
        }

        .message-avatar {
          width: 32px;
          height: 32px;
          border-radius: 50%;
          background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
          color: white;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 0.875rem;
          font-weight: 600;
          flex-shrink: 0;
        }

        .message-content {
          display: flex;
          flex-direction: column;
          gap: 0.25rem;
        }

        .message-content p {
          margin: 0;
          padding: 0.75rem 1rem;
          border-radius: 12px;
          background: #f1f5f9;
          color: #1e293b;
          font-size: 0.875rem;
        }

        .message.mine .message-content p {
          background: #3b82f6;
          color: white;
        }

        .message-time {
          font-size: 0.75rem;
          color: #9ca3af;
          display: flex;
          align-items: center;
          gap: 0.25rem;
        }

        .message.mine .message-time {
          align-self: flex-end;
        }

        .message-input {
          padding: 1.5rem;
          border-top: 1px solid #e5e7eb;
          display: flex;
          gap: 1rem;
        }

        .message-input input {
          flex: 1;
          padding: 0.75rem 1rem;
          border: 1px solid #e5e7eb;
          border-radius: 8px;
          font-size: 0.875rem;
        }

        .message-input input:focus {
          outline: none;
          border-color: #3b82f6;
        }

        .message-input button {
          padding: 0.75rem 1.5rem;
          background: #3b82f6;
          color: white;
          border: none;
          border-radius: 8px;
          cursor: pointer;
          display: flex;
          align-items: center;
          gap: 0.5rem;
          transition: background 0.2s;
        }

        .message-input button:hover:not(:disabled) {
          background: #2563eb;
        }

        .message-input button:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }

        .empty-state, .empty-chat {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          height: 100%;
          color: #9ca3af;
          gap: 1rem;
        }

        .empty-chat h3 {
          margin: 0;
          color: #64748b;
        }

        .empty-chat p {
          margin: 0;
          color: #9ca3af;
          font-size: 0.875rem;
        }

        .loading {
          padding: 2rem;
          text-align: center;
          color: #64748b;
        }

        @media (max-width: 768px) {
          .messages-container {
            grid-template-columns: 1fr;
          }

          .conversations-panel {
            display: ${selectedConversation ? 'none' : 'flex'};
          }

          .messages-panel {
            display: ${selectedConversation ? 'flex' : 'none'};
          }

          .message {
            max-width: 85%;
          }
        }
      `}</style>
    </div>
  );
};

export default Messages;







